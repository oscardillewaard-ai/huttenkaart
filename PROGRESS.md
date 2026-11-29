# PROGRESS

Voortgang van Huttenkaart. Begint een sessie met "ga verder": lees dit bestand en ga verder bij het eerste
punt onder "Nog te doen".

## Afspraken overgenomen van Tarapp (en Prikbord)

Tarapp zit in de repo `oscardillewaard-ai/Tezt` (`public/sportagenda/`); Prikbord (`oscardillewaard-ai/prikbord`)
is dezelfde aanpak in een eigen repo en is mijn sjabloon, plus `nopaves` voor de repo-opzet.
- Geen buildstap, geen frameworks, geen CDN's; ES-modules; Leaflet en lettertypen zelf gehost.
- Gegevens in `localStorage` onder één vaste sleutel `huttenkaart.v1` (verandert nooit); geheimen (sync) onder `huttenkaart.sync`, buiten de back-up.
- Blijvende opslag aanvragen; back-up exporteren (deelmenu, anders download) en importeren (samenvoegen).
- Network-first service worker (`no-cache`), `updateViaCache: 'none'`, `reg.update()` bij terugkomen, herladen pas als er niets open staat, "Wat is er nieuw?" één keer, knop "Nu bijwerken".
- Release: `APP_VERSION` + `CACHE` in `sw.js` + bovenaan `CHANGELOG`; een test bewaakt dat ze gelijk zijn.
- Samen bekijken: Cloudflare Worker + KV met een lange groepscode en koppel-link (zoals Parkenjacht/Prikbord).
- Eigen repo, `main`, deploy naar GitHub Pages via workflow, lint + tests vóór deploy.

## Afwijkingen (met reden)

- **Geen Tarapp-repo gevonden onder die naam**: de afspraken heb ik uit Tezt/Prikbord gelezen. Het GitHub-token van deze sessie werkt niet, dus **de repo `huttenkaart` bestaat nog alleen lokaal** (zie "Voor Oscar").
- **Router: eigen router in de browser, geen BRouter-server** (zie "Routerkeuze").
- **Tochten bevatten hut-id's en coördinaten, geen boog-nummers**, zodat een nieuwe datarelease opgeslagen tochten niet breekt.
- **Datapakketten per gebied zijn gebouwde bestanden in `public/data/`** (OSM-data is te groot en te traag om live op te halen op een telefoon).

## Routerkeuze

**Gekozen: een eigen router in de browser** (`public/js/graaf.js`) over een vooraf gebouwde graaf, met een BRouter-profiel als aanvulling.

- **Nopave-router (nopaves)**: niet geschikt te maken zonder herbouw. Hij is Nederlands (RD-coördinaten, AHN-hoogte, BGT-ondergrond, vlak terrein) en kent geen graden of ferrata's. Hergebruikt is het *idee* (samengetrokken graaf, Dijkstra in een Web Worker, geen routeserver), niet de code. Delen kan later via `tochtmodel`/`graaf` als je dat wilt.
- **BRouter lokaal getest** (v1.7.8, segmenten van brouter.de, `tools/brouter/`): (1) `via_ferrata_scale` zit niet in de segmenten, dus een **graad-limiet is met BRouter onmogelijk**; (2) `highway=via_ferrata` kent BRouter als "onbekend type" (kostenfactor 2); (3) mijn profiel `tools/brouter/huttenkaart.brf` geeft ferrata aan/uit (`&profile:allow_via_ferrata=0`; `false` laat BRouter crashen) en werkt, maar kan alleen aan/uit; (4) een custom profiel op de publieke brouter.de-server heb ik niet getest.
- **Waarom de eigen router**: graad-limiet A–F, het huttennetwerk en de generator rekenen honderden verbindingen door (te veel voor een publieke server), alles werkt offline, en tijd (DAV-formule met ferrata-tempo) en hoogte zitten in één model.
- **Gemeten, dezelfde 9 ferrata's (ingang → uitgang), aandeel van de route dat over de ferrata loopt** (`tools/brouter/vergelijk.mjs`, tegen ruwe OSM-geometrie): eigen router *combi C* 100%, *wandelen* 0% (geen route of eromheen); BRouter *hiking-mountain* 90%, *shortest* 100%, mijn profiel aan 100%, uit 36% (begin- en eindpunt liggen óp de ferrata, dus een restant blijft). Dus: bij ingang/uitgang op de ferrata loopt ook hiking-mountain erdoorheen; het "eromheen lopen" dat je zag gebeurt tussen hutten waar een alternatief bestaat.
- **Een bug die dit blootlegde**: ferrata-bogen met hoge T-graad werden door de T-limiet geblokkeerd (OSM tagt ferrata's vaak T4–T6). Nu beslist voor ferrata alleen de ferrata-graad.

## Gecontroleerd (zelf gemeten) en aannames

Gecontroleerd: `npm test` = 45 unit-tests groen (graden, DAV-tijd, GPX, samenvoegen, sync met de echte worker-code, versieritueel, router/netwerk/generator op de echte pakketten, **ferrata-geometrie tegen ruwe OSM-data**); `node tests/e2e.mjs` = 22 controles groen op een telefoonscherm (390 px, Chromium) voor Rosengarten (5 dagen) en Dachstein (4 dagen): netwerk, hutkaart met bron, generator met max graad C, etappecijfers, hoogteprofiel, wandelalternatief, GPX hele tocht en per dag, slepen, bewaren na herladen, wandelvariant zonder ferrata, geen consolefouten.
Niet gecontroleerd (aanname): echte iPhone/Android (alleen Chromium-emulatie; de iOS-installatie en `navigator.share` voor bestanden zijn niet op een toestel getest); de Cloudflare Worker is getest met een nep-KV, niet live; ferrata-tijden zijn een schatting (geen norm); bronvoorwaarden van Waymarked Trails en OpenTopoMap niet teruggevonden; echte deploy naar GitHub Pages.

## Klaar

Alles uit de opdracht is gebouwd en getest zoals hierboven. Zie README voor gebruik en het update-proces.

## Voor Oscar

1. **De repo `huttenkaart` bestaat nog alleen lokaal in deze sessie** (het GitHub-token van de sessie werkt niet en ik kan geen repo aanmaken). Maak op GitHub een lege repo `oscardillewaard-ai/huttenkaart`, koppel hem en push `main` (de commits staan klaar). Zet daarna Settings → Pages → Source op "GitHub Actions".
2. **Sync-worker** neerzetten (README, 3 stappen) en in de app koppelen.
3. Overweeg Overpass-adres: `overpass-api.de` was in deze sessie geblokkeerd; de workflow *Data verversen* gebruikt het standaardadres.
