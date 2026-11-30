# Huttenkaart 🏔️

Een persoonlijke web-app om meerdaagse huttentochten in de Alpen te ontdekken en te plannen: wandelen, via ferrata en combinaties, elke nacht een andere hut. Voor twee personen, vooral op iPhone en Android. Gebieden nu: **Rosengarten & Latemar** (Dolomieten) en **Dachstein**; het ontwerp is niet regio-specifiek.

Wat de app doet:
- **Kaart** met topo-ondergrond en lagen: via ferrata's gekleurd op graad A–F (van OSM `via_ferrata_scale`, "onbekend" als de graad ontbreekt), bergpaden op T1–T6, gemarkeerde routes (Waymarked Trails), hutten (eigenaar, hoogte, slaapplaatsen, seizoen, contact, ledenkorting, met bron en datum per gegeven), toppen, liften, haltes.
- **Huttennetwerk**: welke hutten zijn binnen X uur aan elkaar te knopen, gekleurd op de zwaarste graad.
- **Ontdek**: kies start, dagen, uren, graad en type; de generator stelt tochten voor met uitleg, ferrata-varianten en rustdag-tips. Ook **bereik** per hut en **via ferrata's als dagtocht** per hut.
- **Eigen graad**: tik een ferrata aan en stel zelf zijn graad in (vooral voor ferrata's zonder graad in OSM); geldt op dit toestel.
- **Tocht**: hutten aantikken, een etappe slepen naar een ander pad, wandelalternatief voor het moeilijkste stuk, per etappe tijd (DAV/SAC-formule), afstand, ↑↓, hoogste punt, graad en hoogteprofiel; totaaloverzicht; **GPX** per dag en voor de hele tocht met hutten en ferrata-ingangen als waypoints.
- **Samen bekijken** via een eigen gratis Cloudflare Worker; werkt offline na het eerste bezoek.

## Installeren op je telefoon
iPhone: open de link in **Safari** → deel-icoon → "Zet op beginscherm". Android: Chrome → menu → "App installeren". Open de app daarna via het icoon. (Blijvende opslag wordt aangevraagd; maak onder Meer af en toe een back-up.)

Adres na deploy: `https://oscardillewaard-ai.github.io/huttenkaart/`

## Lokaal draaien en testen
Node 22.
```bash
npm ci
npm run serve            # http://localhost:8766/huttenkaart/
npm test                 # unit-tests (45) + lint
node tests/e2e.mjs       # browsertest, telefoonscherm, Rosengarten en Dachstein (server moet draaien)
```
In de cloudomgeving: `CHROMIUM_PAD=/opt/pw-browsers/chromium`; elders `npx playwright install chromium`.

## Data bouwen (alleen als je een gebied toevoegt of ververst)
```bash
OVERPASS_URL=https://overpass-api.de/api/interpreter npm run data -- rosengarten dachstein
```
Zie `docs/DATA.md` (formaat) en `RESEARCH.md` (bronnen en licenties). Bronnen worden in `tmp/bron/` gecachet. De workflow *Data verversen* doet hetzelfde op GitHub en zet het resultaat in een branch.

## Router
Eigen router in de browser (`public/js/graaf.js`): een vooraf gebouwde, samengetrokken graaf met T-graden, ferrata-graden en hoogtes, Dijkstra in een Web Worker. Graad-limiet, wandelen/combi/ferrata en het huttennetwerk volgen daaruit. Waarom en hoe BRouter zich verhoudt: `PROGRESS.md` ("Routerkeuze") en `tools/brouter/`.

## Samen bekijken instellen (eenmalig)
1. Cloudflare-dashboard → Workers & Pages → KV → namespace `huttenkaart` maken.
2. Een Worker maken en `proxy/huttenkaart-sync-worker.js` erin plakken; onder Bindings een KV-binding `HUTTEN` aan die namespace koppelen.
3. In de app: Meer → Samen bekijken → adres van de worker invullen → "Groep starten" → "Deel koppel-link" naar je vriendin. Zij opent de link en kiest "Koppelen".
(Of zet het adres vast in de app als je dat wilt: het staat per toestel onder `huttenkaart.sync`.)

## Updates uitrollen (zoals Tarapp)
1. `APP_VERSION` in `public/js/versie.js` ophogen, `CACHE` in `public/sw.js` naar `huttenkaart-v<nummer>`, en bovenaan `CHANGELOG` een regel in gewone taal. `npm test` bewaakt dat ze gelijk zijn.
2. Via een kort branch en pull request naar `main`; samenvoegen na groene tests.
3. Push naar `main` draait de workflow *Deploy naar GitHub Pages* (lint + tests, daarna `public/`). Eenmalig: Settings → Pages → Source: "GitHub Actions".
4. Geïnstalleerde apps halen de nieuwe versie zelf op (network-first service worker, update bij terugkomen in de app), herladen pas als er niets open staat en tonen eenmalig "Wat is er nieuw?". Knop **Meer → Nu bijwerken** wist alleen de app-cache, nooit je tochten.

## Bronnen en licenties
Kaartdata © OpenStreetMap-bijdragers (ODbL); hoogtes uit open Terrain Tiles; Wikidata (CC0); refuges.info (CC BY-SA 2.0); tegels OpenTopoMap/OpenStreetMap; routes Waymarked Trails. Leaflet (BSD-2) zit in `public/vendor/`. Veiligheid: tijden zijn schattingen, graden uit OSM kunnen ontbreken of verouderd zijn; controleer weer, staat van de ferrata en openingstijden.
