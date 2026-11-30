# PROGRESS

Begint een sessie met "ga verder": lees dit bestand en ga verder bij het eerste punt onder "Nog te doen".
Opdracht (30 nov 2026): hele Alpen, PC-first, generator zoals Mountain Beat, zie AUDIT.md en docs/ALPEN-DATA-ONDERZOEK.md.
Branch: `ccr-2d4cfe75-8rz8ti` (sessie-branch; PR naar `main` aan het eind).

## Afspraken van Tarapp (gelezen in `oscardillewaard-ai/Tezt`, `public/sportagenda/`)
Geen buildstap/frameworks/CDN; localStorage `huttenkaart.v1` (nooit wijzigen) + `huttenkaart.sync` (buiten back-up);
network-first `sw.js` (`no-cache`, eigen origin, eigen caches `huttenkaart-`), `updateViaCache: 'none'`, `reg.update()`
bij terugkomen, herladen pas als niets open staat; release = `APP_VERSION` + `CACHE` + `CHANGELOG` (test bewaakt).

## Afwijkingen van het onderzoek (met reden)
- **Lokaal openstreetmap.fr-landsextracten i.p.v. Geofabrik "Alps"**: Geofabrik weigert deze cloudomgeving (connection reset).
  Beieren/Slovenië/Liechtenstein staan daar niet: lokaal alleen hutten via 5 kleine Overpass-vragen (`aanvul-overpass.mjs`).
  In GitHub Actions gebruikt de workflow wél Geofabrik Alps.
- **Hoogte: Terrarium z13 i.p.v. Copernicus GLO-30**: al in gebruik, geen GeoTIFF-lezer nodig, gemeten mediaan 4–10 m t.o.v. OSM-ele.
- **Onbekende ferrata-graad blijft onbekend** (CLAUDE.md); de "graad van de rest van dezelfde ferrata" staat apart (`fa`) en telt alleen als je `afgeleid` kiest.
- **Clubreferentie**: Wikipedia weigert dit IP (rate-limit); Wikidata heeft P127/P5757/P5759/P5761 en dient als onafhankelijke referentie.

## Pipeline (tools/alpen/, volgorde)
1. `python3 -I tools/alpen/extraheer.py tmp/alpen <pbf…>` (pyosmium; ~20 min voor 4,4 GB)
2. `node tools/alpen/punten.mjs` (indeling hut/eten/toegang/top, Wikidata, club, ontdubbelen)
3. `node tools/alpen/ferratas.mjs` (ways → ferrata's)
4. `node tools/alpen/tegels.mjs [--bbox]` (graaf per 0,25°-tegel; ~3 s/tegel, 4 werkers)
5. `node tools/alpen/afronden.mjs` (public/data/alpen/: index, hutten, ferratas, liften, p/, t/)
6. `node tools/alpen/netwerk.mjs` (hut-tot-hut per profiel → n/<profiel>/)
7. `node tools/alpen/rapport.mjs` (docs/COMPLEETHEID.md; SAC/DAV/ÖAV/AVS ≥ 95 % ✅)

## Stand
- [x] AUDIT.md
- [x] Extractie hele Alpen, punten, ferrata's, tegels (lokaal gebouwd), rapport
- [ ] netwerk.mjs draaien; PMTiles; workflow `alpen-data.yml` (maandelijks, release); bootstrap-data in git
- [ ] App: tegels laden (tegels.js klaar, Graaf v2 klaar), PC-first UI, lagen
- [ ] Generator v2 + functies 3–13
- [ ] KLAAR-test, README, PR

## Nog te doen
Zie "Stand". Volgende stap: netwerk draaien, daarna de app ombouwen.
