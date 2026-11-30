# Alpen-data voor Huttenkaart: samenvatting onderzoek (30 nov 2026)

Status-labels: [G] = geverifieerd in bron, [S] = schatting, [?] = onzeker/niet gecontroleerd.

## Kernadvies
- Basis = OpenStreetMap, lokaal verwerkt uit de Geofabrik-extract "Alps" (~2,33 GB .osm.pbf, dagelijks bijgewerkt) [G]. Geen bulkqueries op Overpass (fair use voor regelmatige jobs ~100 queries / 10 MB per dag) [G].
- Verrijken per veld met open bronnen; herkomst per veld opslaan.
- Hut-tot-hut-netwerk maandelijks vooraf berekenen (eigen voetgangersgraaf), publiceren als PMTiles + GeoJSON via GitHub Releases. Alles gratis haalbaar.

## Bronnen hutten
| Bron | Gebruik | Licentie/toegang |
|---|---|---|
| OSM `tourism=alpine_hut`, `wilderness_hut`, `amenity=shelter`+`shelter_type=basic_hut` | Basis geometrie/naam; tags `ele, operator, capacity, opening_hours, reservation, winter_room, website, phone, wikidata, ref:refuges.info` | ODbL [G] |
| refuges.info API | Onbewaakte hutten/bivakken, vooral FR | CC BY-SA 2.0, geen key [G] — aparte laag houden |
| Wikidata SPARQL | ID-brug, hoogte, eigenaar | CC0 [G] |
| Zuid-Tirol open data (data.civis.bz.it, Open Data Hub) | Contactgegevens hutten, wandelroutes (WFS) | CC0/CC-BY [G/?] |
| swisstopo (swissTLM3D Wanderwege, swissALTI3D) | CH+FL paden, hoogte | vrij gebruik, «© swisstopo» [G] |
| hut-reservation.org | >500 hutten (SAC/DAV/ÖAV/AVS) — ALLEEN deeplink `/reservation/book-hut/<id>` via handmatige ID-mapping; geen publieke API, geen scraping/polling [G] |
| Hütten-Holiday, klettersteig.de, Outdooractive, SAC-site, PZS, CAI, FFCAM | Alleen link of handmatige controle, geen open licentie [G] |

Pas op: in OSM zijn veel Almhütten (alleen eten) als `alpine_hut` getagd, vooral Tirol (~300 te veel) [G]. Nuttig voor lunchstops, maar niet als overnachting tellen.

Controle-tellingen (incl. hutten buiten de Alpen): SAC 153, ÖAV 232, DAV 325 (250 in de Alpen), AVS 11 (Zuid-Tirol totaal 96), CAI 722 structuren (~84 Apennijnen), FFCAM 120, PZS ~177 [G]. Verwacht totaal Alpen incl. bivakken 3.500–5.000 [S].

## Via ferrata's
- OSM: `highway=via_ferrata` ÉN `highway=path` + `via_ferrata_scale` (beide ophalen) [G]. Ook `route=via_ferrata`-relaties (concept).
- `via_ferrata_scale` 0–6 ≈ Schall: 1≈A, 2≈B, 3≈C, 4≈D, 5≈E, 6≈F; 0 = zeer licht; tussengraden zoals `2+` [G]. Geen exacte één-op-één met Franse/Italiaanse schalen → originele graad + schaal bewaren, alleen intern normaliseren voor filtering.
- Graad ontbreekt vaak of staat per segment → standaard "fail closed" in streng profiel, opt-in met waarschuwing.
- Alpen ~1.200–2.000 ferrata's [S]; klettersteig.de telt 2.597 in Europa (alleen voor handmatige steekproef, niet overnemen) [G].
- Voorbeeld-algoritme om ways samen te voegen: XCTrails Klettersteigkarte [G].

## Paden, hoogte
- `sac_scale` T1–T6; veel paden zonder → "onbekend" als aparte categorie [G].
- Waymarked Trails-routes: relaties `route=hiking|foot` direct uit de PBF [G].
- Italië: CAI INFOMONT padencatalogus komt uit OSM (ODbL) → OSM is daar de officiële bron [G].
- Oostenrijk AWIS.GIP: geen open dienst [G].
- Hoogte: Copernicus GLO-30 (gratis S3, `--no-sign-request`, EGM2008) [G]; DSM → middelen/afvlakken vóór hoogtemeters tellen. swissALTI3D voor CH-precisie.

## Routing
- BRouter: PR #975 voegt `via_ferrata_scale_limit` (-1..6, fail closed) toe, afhankelijk van lookups 11.3 (testserver sinds sep 2026); merge-status [?]. Profiel `hiking-mountain` vermijdt ferrata's, `shortest` neemt ze mee (eigen test). Alpine profielen van poutnikl (`Hiking-Alpine-SAC6`, `SAC_scale_limit`).
- Valhalla (`max_hiking_difficulty`) en GraphHopper (`hike_rating`) kennen sac_scale maar geen ferrata-graad [G].
- Publieke instances niet voor bulk gebruiken [S].
- Aanbevolen: eigen graaf (osmium + Python/Rust), per hut begrensde Dijkstra (~25 km / 10 u), per moeilijkheidsprofiel. Edge-data: tijd (DIN 33466/DAV: 4 km/u, 300 hm/u stijgen, 500 hm/u dalen; grootste + helft kleinste), km, ↑, ↓, max sac, max ferrata-graad, ferrata-meters, gletsjer (`natural=glacier`), ladder, geometrie. 100k–250k verbindingen per profiel [S]; past in GitHub Actions (6 u/job; publieke repo 4 vCPU/16 GB) [G].

## Koppelen & compleetheid
- Harde sleutels eerst (`wikidata`, `ref:refuges.info`), dan ruimtelijk (≤300 m; bivak ≤150 m) + genormaliseerde naam (stopwoorden Hütte/Rifugio/Refuge/Capanna/Koča/Biwak) ≥0,85, hoogteverschil ≤100 m. Twijfelgevallen naar review-CSV met vaste beslissingen.
- Compleetheidsrapport per land/club bij elke build; build faalt bij >2 % regressie.

## Pipeline (maandelijks, GitHub Actions)
PBF downloaden → osmium tags-filter → extractie + graad-normalisatie → externe bronnen (cache, User-Agent) → matching → graaf + hoogte → edges per profiel → tippecanoe/planetiler PMTiles → compleetheidsrapport → GitHub Release + attributiebestand (ODbL, CC BY-SA, © swisstopo, Copernicus).
Groottes [S]: huts.geojson 2–3 MB, ferratas 3–10 MB, edges 10–150 MB (per regio splitsen), PMTiles 200–600 MB.

## Valkuilen
Licenties niet mengen (ODbL vs CC BY-SA: aparte lagen), geen scraping van gesloten bronnen, OSM-openingstijden vaak verouderd (toon "laatst bevestigd"), graad-conversies verschillen per bron, DSM-ruis, gletsjers en ladders expliciet markeren.
