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

Nog invullen na de tests (zie onder).

## Nog te doen

1. UI (kaart, lagen, netwerk, generator, tochtbewerking, hoogteprofiel, GPX)
2. Opslag, sync-worker, PWA, updates
3. Tests (unit + browser), README, RESEARCH.md afronden
