#!/usr/bin/env python3
"""Stap 1 van de Alpen-pipeline: OSM-PBF -> tussenbestanden (NDJSON) in tmp/alpen/.

    python3 -I tools/alpen/extraheer.py <uit-map> <bestand.osm.pbf> [meer.osm.pbf ...]

Leest een of meer PBF-bestanden (in Actions: de Geofabrik-extract "Alps"; lokaal: landsextracten,
die elkaar aan de grenzen overlappen, daarom ontdubbelen we op OSM-id). Alleen wat binnen de
Alpengrens uit data/alpen.json valt. De filters draaien in C++ (pyosmium), Python ziet alleen
objecten met de gezochte sleutels.

Uitvoer:
  wegen/x<tx>y<ty>.ndjson   loopbare wegen per tegel (met marge), coordinaten als gehele getallen x 1e7
  punten.ndjson            hutten, eetgelegenheden, toppen, passen, parkeren, ov, liftstations, dorpen
  liften.ndjson            kabelbanen/stoeltjesliften/funiculars met lijn
  gletsjers.ndjson         gletsjervlakken (buitenringen, vereenvoudigd)
  ferratarelaties.ndjson   route=via_ferrata-relaties met hun way-leden
"""
import json
import math
import os
import sys

import osmium

HIER = os.path.dirname(os.path.abspath(__file__))
CONFIG = json.load(open(os.path.join(HIER, '..', '..', 'data', 'alpen.json'), encoding='utf-8'))
T = CONFIG['tegel']
O_LON, O_LAT, MAAT, MARGE = T['oorsprong']['lon'], T['oorsprong']['lat'], T['maat'], T['marge']
GRENS = CONFIG['grens']

WEG_SOORTEN = {
    'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'track', 'path', 'footway', 'steps',
    'via_ferrata', 'bridleway', 'cycleway', 'pedestrian', 'living_street', 'service', 'ladder',
}
WEG_TAGS = ('highway', 'name', 'ref', 'sac_scale', 'via_ferrata_scale', 'trail_visibility', 'foot', 'access', 'area',
            'service', 'footway', 'ladder', 'bridge', 'tunnel', 'via_ferrata', 'climbing', 'safety_rope', 'check_date',
            'oneway', 'oneway:foot', 'incline')
LIFT_SOORTEN = {'cable_car', 'gondola', 'chair_lift', 'mixed_lift', 'funicular'}


# ---- Alpengrens: punt-in-veelhoek, versneld met een raster van 0,05 graad ----
def in_veelhoek(lon, lat, pg=GRENS):
    binnen = False
    j = len(pg) - 1
    for i in range(len(pg)):
        xi, yi = pg[i]
        xj, yj = pg[j]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            binnen = not binnen
        j = i
    return binnen


RASTER = 0.05
_cel = {}


def in_alpen(lon, lat):
    """Binnen de grens, met ~1 cel marge (een cel telt als een van de hoeken of het midden erin valt)."""
    k = (math.floor(lon / RASTER), math.floor(lat / RASTER))
    v = _cel.get(k)
    if v is None:
        x0, y0 = k[0] * RASTER, k[1] * RASTER
        v = any(in_veelhoek(x0 + dx * RASTER, y0 + dy * RASTER) for dx in (-1, 0, 0.5, 1, 2) for dy in (-1, 0, 0.5, 1, 2))
        _cel[k] = v
    return v


def tegels_van(lons, lats):
    """Alle tegels die de bbox (plus marge) van een lijn raakt."""
    x0 = math.floor((min(lons) - MARGE - O_LON) / MAAT)
    x1 = math.floor((max(lons) + MARGE - O_LON) / MAAT)
    y0 = math.floor((min(lats) - MARGE - O_LAT) / MAAT)
    y1 = math.floor((max(lats) + MARGE - O_LAT) / MAAT)
    return [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]


class Uitvoer:
    def __init__(self, map_):
        self.map = map_
        os.makedirs(os.path.join(map_, 'wegen'), exist_ok=True)
        self.open = {}
        self.vast = {n: open(os.path.join(map_, n + '.ndjson'), 'w', encoding='utf-8') for n in ('punten', 'liften', 'gletsjers', 'ferratarelaties')}
        self.tel = {}

    def weg(self, tegel, regel):
        f = self.open.get(tegel)
        if f is None:
            if len(self.open) > 400:  # niet te veel bestanden tegelijk open
                for x in self.open.values():
                    x.close()
                self.open.clear()
            f = open(os.path.join(self.map, 'wegen', f'x{tegel[0]}y{tegel[1]}.ndjson'), 'a', encoding='utf-8')
            self.open[tegel] = f
        f.write(regel)

    def schrijf(self, soort, obj):
        self.vast[soort].write(json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + '\n')
        self.tel[soort] = self.tel.get(soort, 0) + 1

    def sluit(self):
        for f in list(self.open.values()) + list(self.vast.values()):
            f.close()


def punt_soort(t):
    """Grove soort van een puntobject; de echte indeling (hut/eten/...) gebeurt later in Node."""
    if t.get('tourism') in ('alpine_hut', 'wilderness_hut') or (t.get('amenity') == 'shelter' and t.get('shelter_type') == 'basic_hut'):
        return 'hut'
    if t.get('tourism') in ('guest_house', 'hotel', 'hostel', 'chalet'):
        return 'logies'
    if t.get('amenity') in ('restaurant', 'cafe', 'biergarten'):
        return 'eten'
    if t.get('natural') == 'peak' and t.get('name'):
        return 'top'
    if (t.get('natural') == 'saddle' or t.get('mountain_pass') == 'yes') and t.get('name'):
        return 'pas'
    if t.get('amenity') == 'parking':
        return 'parkeer'
    if t.get('highway') == 'bus_stop' or t.get('railway') in ('station', 'halt') or t.get('amenity') == 'bus_station':
        return 'ov'
    if t.get('aerialway') == 'station':
        return 'liftstation'
    if t.get('place') in ('town', 'village', 'hamlet') and t.get('name'):
        return 'dorp'
    return None


def main():
    uit_map, bestanden = sys.argv[1], sys.argv[2:]
    os.makedirs(uit_map, exist_ok=True)
    out = Uitvoer(uit_map)
    gezien_w, gezien_n, gezien_r = set(), set(), set()
    sleutels = ('highway', 'tourism', 'amenity', 'natural', 'mountain_pass', 'railway', 'aerialway', 'place', 'route')

    for pad in bestanden:
        print('lees', pad, flush=True)
        fp = (osmium.FileProcessor(pad)
              .with_locations()
              .with_areas(osmium.filter.TagFilter(('natural', 'glacier')))
              .with_filter(osmium.filter.KeyFilter(*sleutels)))
        n_w = 0
        for o in fp:
            if o.is_area():
                if o.tags.get('natural') != 'glacier':
                    continue
                aid = o.id
                if aid in gezien_r:
                    continue
                ringen = []
                try:
                    for ring in o.outer_rings():
                        pts = [(round(n.lon, 5), round(n.lat, 5)) for n in ring]
                        if len(pts) >= 4:
                            ringen.append(pts)
                except osmium.InvalidLocationError:
                    continue
                if not ringen or not in_alpen(*ringen[0][0]):
                    continue
                gezien_r.add(aid)
                out.schrijf('gletsjers', {'id': aid, 'naam': o.tags.get('name'), 'ringen': ringen})
                continue

            t = o.tags
            if o.is_node():
                if o.id in gezien_n:
                    continue
                soort = punt_soort(t)
                if not soort:
                    continue
                lon, lat = o.location.lon, o.location.lat
                if not in_alpen(lon, lat):
                    continue
                gezien_n.add(o.id)
                out.schrijf('punten', {'id': f'n{o.id}', 'soort': soort, 'lon': round(lon, 6), 'lat': round(lat, 6),
                                       'tags': dict(t), 'ts': o.timestamp.strftime('%Y-%m-%d')})
                continue

            if o.is_way():
                if o.id in gezien_w:
                    continue
                try:
                    lons = [n.lon for n in o.nodes]
                    lats = [n.lat for n in o.nodes]
                except osmium.InvalidLocationError:
                    continue
                if len(lons) < 2:
                    continue
                hw = t.get('highway')
                aw = t.get('aerialway')
                if hw in WEG_SOORTEN or (hw is None and t.get('railway') == 'funicular'):
                    pass
                mid = len(lons) // 2
                if not (in_alpen(lons[0], lats[0]) or in_alpen(lons[mid], lats[mid]) or in_alpen(lons[-1], lats[-1])):
                    continue
                gezien_w.add(o.id)
                if hw in WEG_SOORTEN and t.get('area') != 'yes':
                    tags = {k: t[k] for k in WEG_TAGS if k in t}
                    regel = json.dumps({'id': o.id, 't': tags, 'x': [round(v * 1e7) for v in lons], 'y': [round(v * 1e7) for v in lats],
                                        'nd': [n.ref for n in o.nodes]}, ensure_ascii=False, separators=(',', ':')) + '\n'
                    for tg in tegels_van(lons, lats):
                        out.weg(tg, regel)
                    n_w += 1
                    continue
                if aw in LIFT_SOORTEN or t.get('railway') == 'funicular':
                    out.schrijf('liften', {'id': f'w{o.id}', 'soort': aw or 'funicular', 'tags': dict(t),
                                           'lijn': [[round(a, 6), round(b, 6)] for a, b in zip(lons, lats)]})
                    continue
                soort = punt_soort(t)
                if soort in ('hut', 'logies', 'eten', 'parkeer', 'ov', 'top', 'pas'):
                    out.schrijf('punten', {'id': f'w{o.id}', 'soort': soort, 'lon': round(sum(lons) / len(lons), 6), 'lat': round(sum(lats) / len(lats), 6),
                                           'tags': dict(t), 'ts': o.timestamp.strftime('%Y-%m-%d')})
                continue

            if o.is_relation():
                if o.id in gezien_r:
                    continue
                if t.get('route') == 'via_ferrata':
                    gezien_r.add(o.id)
                    out.schrijf('ferratarelaties', {'id': f'r{o.id}', 'tags': dict(t), 'wegen': [m.ref for m in o.members if m.type == 'w']})
        print(f'  {n_w} wegen; totaal {out.tel}', flush=True)
    out.sluit()


if __name__ == '__main__':
    main()
