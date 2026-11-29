# Dataformaat van een gebiedspakket (`public/data/<id>/`)

Gebouwd door `node tools/bouw/bouw.mjs <id…>` uit `data/regios.json`. Alles is JSON; getallen zijn gehele getallen waar dat kan.

- `meta.json`: `{id, naam, subtitel, bbox, gebouwd, bronnen[{naam, licentie, url, datum}], tellingen}`
- `huts.json`: `{huts[]}`; elke hut: `id` (OSM `n/w/r<id>`, `wd<Q>`, `rf<id>`), `naam`, `lon`, `lat`, `soort` (bemand/onbemand), `hoogte`, `eigenaar{klasse,tekst}`, `capaciteit`, `seizoen`, `contact{tel,mail,web}`, `gegenrecht{waarde,uitleg}`, `bron{veld → osm|wd|rf|dem|afg}`, `datum{osm,wd,rf}`, `n`/`nd` (graafknoop en afstand in m).
- `poi.json`: `{poi[], liften[]}`; poi: `soort` (top/pas/lift/ov/parkeer/dorp), `naam`, `lon`, `lat`, `hoogte`, `n`, `nd` (voor lift/ov/parkeer/dorp).
- `graph.json`: de samengetrokken routegraaf.
  - `nodes`: `x`, `y` (lon/lat × 1e5), `e` (hoogte m).
  - `edges` (kolommen, één waarde per boog): `a`, `b` (knopen), `l` lengte m, `op`/`af` hm in richting a→b, `k` klasse (0 pad, 1 track, 2 trap, 3 weg, 4 drukke weg, 5 fietspad), `s` T-graad 1–6 (0 onbekend), `f` ferrata (0 geen; 1–13 = rang×2+1; 99 graad onbekend), `fi` graad afgeleid van buur, `n` index in `namen`; geometrie van de tussenpunten: `gs` (offsets), `gx`/`gy` (stappen ×1e5), `ge` (hoogte).
  - Een *code* in de router is `boog×2 + richting` (0 = a→b).

Nieuw gebied: regel in `data/regios.json` (bbox [west, zuid, oost, noord]), daarna `npm run data -- <id>`. Een bbox van ~0,6° × 0,3° geeft ~4 MB graaf (gzip ~1 MB).
