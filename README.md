# Huttenkaart 🏔️

Persoonlijke web-app om meerdaagse huttentochten in de **hele Alpen** te ontdekken, plannen en genereren: wandelen,
via ferrata en combinaties, elke nacht een andere hut. Voor twee personen; eerst voor de pc, ook bruikbaar op de telefoon.

Adres: `https://oscardillewaard-ai.github.io/huttenkaart/`

## Wat de app doet
- **Pc-indeling**: links de tocht als dagplanning, midden de kaart, rechts details (hut, ferrata, etappe). Op de
  telefoon de kaart met een onderpaneel.
- **Lagen**: via ferrata's op graad (A–F), bergpaden op SAC-graad (T1–T6), hutten (club/privé/onbemand), eten, toppen,
  liften, ov, parkeren, gletsjers, het vooraf berekende huttennetwerk en gemarkeerde routes.
- **Tochtgenerator** (zoals Mountain Beat): regio of eigen startpunt, eerste dag, aantal dagen, max. uren en
  hoogtemeters per dag, max. ferrata- en SAC-graad, max. hoogte, type, lus of lineair, gletsjers en liften ja/nee.
  Uitvoer: gerangschikte complete tochten met uitleg en de beste startpunten (parkeren, ov, lift).
  Bij *Combinatie* kies je hoe ferrata's meetellen: alleen als het niet anders kan, onderweg zonder omweg, of
  minstens 1–3 ferrata-dagen. Daarnaast toppen als omweg (1–3 of waar het in de dag past) en asfalt vermijden.
- **Gebied kiezen**: de Alpen als puzzelkaart met aanklikbare gebieden, filter per land, en inkleuren op
  ferrata-dichtheid, hutten of toppen; per gebied de tellingen (hutten, ferrata's per graad, toppen).
- **Werkwijze op de pc**: na het zoeken staan de voorstellen naast elkaar op de kaart (elk een kleur en nummer); muis
  erboven of ← → om ze te bekijken, *Naast elkaar* voor een tabel, *Wijzig* om de zoekvraag aan te passen zonder de
  voorstellen kwijt te raken. Bij een tocht: ← → of 1–9 door de dagen, vanuit een etappe naar de hut van die nacht,
  een hut op de kaart aanklikken om een nacht te vervangen of een extra nacht in te voegen (met *Ongedaan maken*), en
  een vaste werkbalk (opslaan, boeken, kosten, GPX, PDF).
- **Per etappe**: afstand, ↑/↓ wandelen, tijd (DIN 33466/DAV per deelstuk), tijd op de ferrata (schatting), hoogste
  punt, zwaarste graad, hoogteprofiel, lunch onderweg, liftoptie (tijd en hoogtemeters die het scheelt), toppen,
  sneeuwrisico (schatting) en gletsjeradvies.
- **Ferrata's** als *doorgang* (met volle rugzak, met wandelalternatief waar het kan) of *extra* (dagtocht vanuit de
  hut), met originele + genormaliseerde graad, lengte, hoogteverschil, instap/uitstap, en een eigen graad die je zelf
  kunt instellen.
- **Terugweg** bij lineaire tochten: ov via Transitous, taxi-indicatie. **Boekingslijst** met tijdlijn (eigen lijst in
  `public/data/boeking.json`), **kosten** per persoon (schatting, met NKBV/Alpenverein-korting), **GPX** per dag en
  totaal, **PDF-reisgids**, tochten **opslaan**, **samen bekijken** en **2–3 tochten vergelijken**.

Eerlijk over de data: elk gegeven heeft een bron; wat niet in open data staat (boekingsstart, prijzen, zomerbedrijf
van liften) staat er als "onbekend" of "schatting". Zie `AUDIT.md` en `docs/COMPLEETHEID.md`.

## Lokaal draaien en testen
Node 22.
```bash
npm ci
npm run data:bootstrap   # zet de bootstrap-data (Rosengarten + Dachstein) in public/data/alpen
npm run serve            # http://localhost:8766/huttenkaart/
npm test                 # unit-tests + lint (op de echte data)
node tests/e2e.mjs       # browsertest pc + telefoon: Rosengarten en Dachstein, alle knoppen (server moet draaien)
```
In de cloudomgeving: `CHROMIUM_PAD=/opt/pw-browsers/chromium`; elders `npx playwright install chromium`.
`GEEN_OV=1` slaat de echte ov-planner over.

## Data voor de hele Alpen
Maandelijks automatisch via de workflow **Alpen-data** (Geofabrik "Alps"-PBF → `tools/alpen/` → GitHub Release
`data-laatste` → deploy). Met de hand: Actions → Alpen-data → Run workflow (~1 uur). Lokaal bouwen: zie PROGRESS.md
("Pipeline"); formaat in `docs/DATA.md`; bronnen en licenties in `docs/ALPEN-DATA-ONDERZOEK.md` en `RESEARCH.md`.

## Updates uitrollen (zoals Tarapp)
1. Werk op een kort branch (`feat/…`, `fix/…`) en open een pull request naar `main`.
2. Bij een release: `APP_VERSION` in `public/js/versie.js` ophogen, `CACHE` in `public/sw.js` naar
   `huttenkaart-v<nummer>`, en bovenaan `CHANGELOG` een regel in gewone taal. `npm test` bewaakt dat ze gelijk zijn.
3. `npm test` en `node tests/e2e.mjs` groen → samenvoegen. Een push naar `main` draait **Deploy naar GitHub Pages**
   (haalt de nieuwste datarelease op, lint + tests, daarna `public/`). Eenmalig: Settings → Pages → Source: "GitHub Actions".
4. Geïnstalleerde apps halen de nieuwe versie zelf op (network-first service worker, `updateViaCache: 'none'`, update
   bij terugkomen in de app), herladen pas als er niets open staat en tonen eenmalig "Wat is er nieuw?". **Meer → Nu
   bijwerken** wist alleen de eigen app-cache, nooit je tochten (`huttenkaart.v1`).

## Samen bekijken instellen (eenmalig)
1. Cloudflare-dashboard → Workers & Pages → KV → namespace `huttenkaart` maken.
2. Een Worker maken met `proxy/huttenkaart-sync-worker.js`; KV-binding `HUTTEN` aan die namespace.
3. In de app: Meer → adres van de worker → "Groep starten" → "Deel koppel-link" naar je vriendin.

## Licentie
De code is open source onder de **MIT-licentie** (`LICENSE`). De kaartdata is afgeleid van OpenStreetMap en valt onder de **ODbL 1.0** (© OpenStreetMap-bijdragers); Leaflet houdt zijn eigen BSD-2-licentie.

## Bronnen en licenties
Kaartdata © OpenStreetMap-bijdragers (ODbL); Wikidata (CC0); hoogtes uit AWS Terrain Tiles; tegels OpenTopoMap
(CC-BY-SA)/OpenStreetMap; routes Waymarked Trails; ov Transitous. Leaflet (BSD-2) in `public/vendor/`.
Veiligheid: tijden, sneeuwrisico en kosten zijn schattingen; graden uit OSM kunnen ontbreken of verouderd zijn.
Controleer weer, lawine- en sneeuwbulletins, de staat van de ferrata en openingstijden.
