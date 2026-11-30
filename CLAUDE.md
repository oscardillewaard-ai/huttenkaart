# Huttenkaart: afspraken voor Claude Code

Meerdaagse huttentochten in de Alpen plannen (wandelen, via ferrata, combinaties). Persoonlijke PWA voor twee mensen. Praat Nederlands met Oscar; code-commentaar in het Nederlands.

## Afspraken van Tarapp (niet van afwijken zonder het te noteren in PROGRESS.md)
Geen buildstap, geen frameworks, geen CDN's; ES-modules; Leaflet zelf gehost. Opslag in `localStorage` onder `huttenkaart.v1` (verandert nooit), sync-gegevens onder `huttenkaart.sync` (buiten de back-up). Network-first `sw.js` met `cache: 'no-cache'`, alleen eigen origin, alleen eigen caches (`huttenkaart-`). `updateViaCache: 'none'`, `reg.update()` bij terugkomen, herladen pas als er niets open staat. Release: `APP_VERSION` + `CACHE` + `CHANGELOG`. Geen trek-omlaag-om-te-verversen. Alle apps op `oscardillewaard-ai.github.io` delen één origin: houd localStorage klein en raak andere apps niet aan.

## Mappen
- `public/`: de app. `js/graaf.js` (graaf, profiel, Dijkstra), `tegels.js` (tegels samenvoegen), `data.js` (Alpen-data laden), `etappe.js` (cijfers, profiel, alternatief), `ontdek.js` (ferrata-groepen, dagtochten, eigen graden), `generator.js`, `tochtmodel.js` (tocht + details), `reis.js` (lunch, lift, toppen), `seizoen.js`, `boeking.js`, `kosten.js`, `terugweg.js`, `gids.js` (PDF), `kaart.js`, `schermen.js` (HTML), `app.js` (controller), `store.js`/`validate.js`/`merge.js`/`sync.js`, `rekenaar.js`+`werker.js`+`rekenkern.js` (Web Worker), `data/alpen/` (gebouwd of uit de release; niet in git), `data/boeking.json` (eigen boekingslijst).
- `tools/alpen/`: Alpen-pipeline uit de Geofabrik-PBF (zie PROGRESS.md en docs/DATA.md). `data/bootstrap/alpen/`: klein vast deel in git voor tests. `tools/brouter/`: BRouter-profiel en vergelijking.
- `proxy/`: sync-worker (Cloudflare). `tests/`: unit-tests (`*.test.mjs`) en `e2e.mjs`.
- `data/regios.json`: regio's voor de generator; `data/alpen.json`: Alpengrens en tegelraster. Bestandsformaat: `docs/DATA.md`.

## Regels
- Tochten bevatten hut-id's en coördinaten, **nooit boog-nummers** (die veranderen bij een nieuwe datarelease).
- Een ferrata wordt aan de ferrata-graad getoetst, niet aan de T-limiet. Onbekende graad blijft onbekend.
- Elk gegeven in de UI heeft een bron; verzin geen hutgegevens. Ledenkorting is afgeleid en zo gemarkeerd.
- Nieuwe handeling → test via de knoppen in `tests/e2e.mjs`. Rekenwerk → unit-test op de echte pakketten.
- Respecteer de gebruiksvoorwaarden: geen scraping van hut-reservation.org of ferrata-sites; Overpass alleen voor kleine vragen met User-Agent, cache en pauzes (bulk via de PBF); Transitous alleen op knopdruk.

## Werkwijze
Korte branches (`feat/`, `fix/`, `docs/`, `chore/`), pull request naar `main`, nooit `--force` op `main`. `npm test` en `node tests/e2e.mjs` groen vóór samenvoegen.
