# Alpen-data: formaat en pipeline

Gebouwd door `tools/alpen/` (volgorde in PROGRESS.md en de workflow `.github/workflows/alpen-data.yml`). De volledige
data (~600 MB) staat niet in git maar in de GitHub Release `data-laatste`; de deploy zet hem in `public/data/alpen/`.
In git staat een klein, vast deel in `data/bootstrap/alpen/` (alle hutten/ferrata's/liften + tegels rond
Rosengarten en Dachstein) voor tests en een eerste deploy (`npm run data:bootstrap`).

## Bestanden in `public/data/alpen/`
- `index.json`: `{gebouwd, osmDatum, tegel:{oorsprong, maat, marge}, grens, tegels[], tellingen, bronnen[]}`
- `hutten.json`: `{hutten[]}`; per hut `id` (OSM `n/w/r<id>` of `wd<Q>`), `naam`, `lon`, `lat`, `hoogte`, `land`, `bemand`,
  `club` (SAC/DAV/ÖAV/AVS/CAI/…/prive/gemeente/anders/null), `beheer`, `capaciteit`, `seizoen` (OSM `opening_hours`),
  `winterraum`, `reservering`, `contact{tel,mail,web}`, `wikidata`, `refugesInfo`, `avId{dav,oeav}`, `sacId`, `gegenrecht`,
  `reden` (waarom dit een hut is), `bron{veld → osm|wd|dem|afg:…}`, `datum{osm,wd,gecontroleerd}`, en de koppeling aan de
  graaf: `g` = exacte knoopcoördinaat [x, y] (× 1e7), `gd` = afstand tot het pad in m, `gt` = tegel.
- `ferratas.json`: `{ferratas[]}`; per ferrata `i`, `sleutel` (`w<kleinste OSM-way-id>`, stabiel; voor eigen graden),
  `naam`, `origineel` (OSM-graden per stuk, onveranderd), `rang` (0–6, A=1 … F=6; zwaarste bekende stuk; null =
  onbekend), `onbekendM`, `lengte`, `hm` (hoogste − laagste punt), `op`/`af` (opgeteld stijgen/dalen van instap naar uitstap, uit de DEM van de bogen; voor de tijdschatting), `instap`/`uitstap` [lon, lat, hoogte] (laagste/hoogste echte uiteinde van de OSM-lijn; zonder bruikbare uiteinden het laagste/hoogste punt), `ladders`, `bbox`.
- `liften.json`: `{liften[]}`; `id`, `naam`, `soort`, `dal`, `berg`, `hoogteDal/Berg`, `lengte`, `duurMin` (OSM of
  geschat), `gDal`/`gBerg` (knopen), `web`, `opening`.
- `t/<tegel>.json`: routegraaf van één 0,25°-tegel.
  - `nodes`: `dx`, `dy` (stappen, × 1e7: exacte OSM-coördinaten), `e` (hoogte m).
  - `edges` (kolommen): `a`, `b`, `l` (m), `op`/`af` (hm a→b), `k` (0 pad, 1 track, 2 trap, 3 weg, 4 drukke weg,
    5 fietspad, 6 ladder; in de browser 7 = lift), `s` (T-graad, 0 onbekend), `f` (0 geen ferrata; 1–13 = rang×2+1;
    99 graad onbekend), `fa` (graad van de rest van dezelfde ferrata, alleen voor opt-in), `fr` (ferrata-index + 1),
    `gl` (m over gletsjer), `ld` (ladder), `n` (naam-index); geometrie `gs` (offsets), `gx`/`gy` (stappen × 1e5), `ge`.
  - Een boog hoort bij de tegel waar zijn middelste punt ligt; knopen worden in de browser op exacte coördinaat
    samengevoegd (`public/js/tegels.js`).
- `p/<tegel>.json`: `eten[]`, `toegang[]` (parkeer/ov/lift, alleen binnen 8 km van een hut; `bij` = naamhint),
  `toppen[]`, `passen[]`, `dorpen[]`, `gletsjers[]` (vereenvoudigde vlakken).
- `nk/<profiel>/<tegel>.json`: kaartversie van het hut-netwerk (directe verbindingen, ≤ 7 u, zonder omwegen).
- `n/<profiel>/<tegel>.json` (alleen in de release): alle hut↔hut- en hut→toegang-verbindingen per profiel met
  `u` (uren), `km`, `op`, `af`, `sac`, `f` (zwaarste ferrata), `fm` (ferrata-m), `fo`, `gl`, `ld`, `top`, `via`.
- `rapport.json`: compleetheid per club en land (ook `docs/COMPLEETHEID.md`).

## Release-bestanden
`app-data.tar.gz` (alles hierboven behalve `n/`), `netwerk-volledig.tar.gz`, `alpen.pmtiles` (lagen hutten, ferratas,
gletsjers, netwerk, liften; z6–14), `hutten.geojson`, `ferratas.geojson`, `rapport.json`, `COMPLEETHEID.md`, `ATTRIBUTIE.md`.

## Profielen van het netwerk
`wandel-t3`, `wandel-t4`, `wandel-t5`, `ferrata-b`, `ferrata-c`, `ferrata-d`, `ferrata-f` (geen gletsjer) en `alpien-c`
(met gletsjer). Onbekende ferrata-graad telt niet mee ("fail closed").

## Eigen boekingslijst
`public/data/boeking.json`: per hut systeem, hut-reservation-id (alleen zelf opgezocht), boekingsstart, prijzen,
"laatst gecheckt". Uitleg staat bovenin het bestand.
