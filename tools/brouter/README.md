# BRouter-profiel voor wandelen + via ferrata

`huttenkaart.brf` is een aangepaste kopie van het profiel `hiking-mountain` (Poutnik, brouter-profielen).

## Gebruik (lokaal, getest met BRouter 1.7.8)
1. BRouter-jar: https://github.com/abrensch/brouter/releases (brouter-1.7.8.zip)
2. Segment `E10_N45.rd5` (Dolomieten én Dachstein, ~200 MB): https://brouter.de/brouter/segments4/
3. **De actuele `lookups.dat` en profielen van brouter.de gebruiken** (`https://brouter.de/brouter/profiles2/`), want de segmenten hebben lookup-versie 11 en de jar levert versie 10.
4. `huttenkaart.brf` in dezelfde map zetten, server starten:
   `java -cp brouter-1.7.8-all.jar btools.server.RouteServer segments4 profiles customprofiles 17777 2`
5. Route: `/brouter?lonlats=lon,lat|lon,lat&profile=huttenkaart&alternativeidx=0&format=geojson`
   Zonder ferrata: voeg `&profile:allow_via_ferrata=0` toe (**`0`, niet `false`**: `false` laat BRouter crashen).

## Beperkingen
- `via_ferrata_scale` zit niet in de BRouter-segmenten (`lookups.dat` kent alleen `highway=via_ferrata`). Een **graad-limiet is daarom onmogelijk**; alleen ferrata aan of uit.
- BRouter begrenst de kostenfactor naar beneden op 1,0: een ferrata kan niet aantrekkelijker worden dan een gewoon pad.
- Vergelijken met de eigen router: `BROUTER_URL=http://localhost:17777 node tools/brouter/vergelijk.mjs`.
