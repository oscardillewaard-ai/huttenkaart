# RESEARCH: databronnen en bestaande apps

Onderscheid: **gecontroleerd** = ik heb het in deze sessie zelf opgehaald of gemeten; **aanname** = uit mijn kennis, niet nagelopen.

## a) Databronnen

| Bron | Wat levert het | Toegang en licentie | Status in de app |
|---|---|---|---|
| **OpenStreetMap via Overpass** | wegen/paden (`sac_scale`), `highway=via_ferrata` + `via_ferrata_scale`, hutten (`tourism=alpine_hut`), toppen, liften, haltes | ODbL; Overpass is een publieke dienst: eerlijke User-Agent, één verzoek tegelijk, cachen. *Gecontroleerd*: `overpass-api.de` is vanuit mijn omgeving geblokkeerd, de mirror `maps.mail.ru` werkte; adres via `OVERPASS_URL`. | **Gebruikt** (bouwtijd, `tools/bouw/`) |
| **Wikidata** (SPARQL) | hoogte (P2044), capaciteit (P1083), eigenaar (P127), website (P856) | CC0. *Gecontroleerd*: werkt, voor Rosengarten gaf de box-query rijen met hoogte. Dekking klein. | **Gebruikt** als aanvulling waar OSM niets heeft |
| **refuges.info** | vooral onbewaakte hutten, slaapplaatsen | CC BY-SA 2.0 (staat in elk API-antwoord, *gecontroleerd*). *Gecontroleerd*: Rosengarten geeft maar 8 punten, waarvan 2 waterbronnen en 1 "te onderzoeken gebouw": daarom filter op type. | **Gebruikt** (alleen echte hutten) |
| **Terrain Tiles (Terrarium) op AWS** | hoogte (SRTM, EU-DEM e.a., ~13 m/pixel op zoom 13) | open data (AWS Open Data); *aanname* over de exacte voorwaarden, bronvermelding staat in de app. *Gecontroleerd*: tegels laden. | **Gebruikt** voor alle hoogtemeters |
| **Waymarked Trails** | gemarkeerde (lange-afstands)routes als kaartlaag | *Gecontroleerd*: tegels laden; er is geen bruikbare lijst via `by_area` (leeg antwoord). *Niet gevonden*: officiële gebruiksvoorwaarden voor tegels (zoekopdracht gaf alleen afgeleide bronnen; content vermoedelijk CC BY-SA, *aanname*). | **Alleen als tegellaag** (`tile.waymarkedtrails.org`), standaard uit, attributie getoond. Geen bulkgebruik, geen caching in de service worker. |
| **hut-reservation.org** | boekingen en hutgegevens van (voornamelijk Zwitserse, ook DAV/ÖAV) hutten | *Gecontroleerd*: `…/api/v1/reservation/hutInfo/<id>` geeft JSON, maar dat is een onofficiële API van hun eigen website. *Niet gevonden*: gebruiksvoorwaarden die dit toestaan (zoekopdracht onbeslist). | **Niet gebruikt voor data.** Alleen een deep-link naar de site en een zoeklink per hut. In OSM staat voor 0 van 349 hutten een hut-reservation-link. |
| **Alpenverein-hutgegevens** (alpsonline, hut-info) | openingstijden, boekingen | geen open API gevonden (*aanname*) | **Niet gebruikt**; seizoen alleen uit OSM `opening_hours`, anders "onbekend: controleer bij de hut". |
| **via-ferrata.de / klettersteig.de** | graden, beschrijvingen | geen open licentie of API gevonden (*aanname*); niet gescraped | **Niet gebruikt**: graden komen uit OSM; ontbrekende graad = "onbekend" |
| **OpenTopoMap-tegels** | topo-ondergrond | CC-BY-SA; eigen gebruiksregels niet gevonden (*zoekopdracht onbeslist*); een wikiregel suggereert dat de URL ooit stopt. Daarom is "Standaard" (OSM) een tweede ondergrond en staat de tegel-URL op één plek (`kaart.js`). | **Gebruikt**, met attributie |
| **OSM-tegels** | tweede ondergrond | OSMF-tegelbeleid (geen bulk, attributie); *aanname* dat persoonlijk gebruik past | **Gebruikt** |

### Wat OSM wel en niet geeft (gecontroleerd, Rosengarten + Dachstein)
- `via_ferrata_scale` komt in meerdere schrijfwijzen voor: `0`–`6`, `2+`, `3-`, letters (`C`), en soms ontbreekt hij. Rosengarten: 20 van 79 `via_ferrata`-wegen zonder graad; Dachstein: 5 van 155. → `public/js/graad.js` rekent om (A=1 … F=6, `0` = lichter dan A, `+/−` = halve stap) en houdt "onbekend" onbekend; 4 stukken zonder graad erven de graad van een buur met dezelfde naam (gemarkeerd).
- Ferrata's staan ook als `highway=path` + `via_ferrata_scale` (29 in Rosengarten): beide zijn meegenomen.
- Ferrata-wegen zijn vaak `sac_scale` T4–T6 getagd, ongeacht de ferrata-graad. De router toetst ferrata's daarom aan de ferrata-graad en niet aan de T-limiet (dit was een echte bug, zie PROGRESS).
- Hutgegevens zijn schaars: Rosengarten 24 van 138 met capaciteit, 15 met openingstijden; Dachstein 9 met openingstijden. De app toont "onbekend" in plaats van iets te verzinnen, met de bron en datum waar een waarde wél bestaat.
- `tourism=guest_house` in Dachstein is overwegend dorpspension (129 van 211): alleen opgenomen met een hutnaam én ≥ 1300 m.

### Combineren tot één hutrecord
OSM is leidend (naam, plek). Wikidata en refuges.info vullen alleen lege velden aan. Elk veld heeft een bron (`bron.<veld>`: osm/wd/rf/dem/afg) en de datum staat per bron (`datum`): OSM = laatste bewerking van het element, Wikidata/refuges = ophaaldatum. De hutkaart toont dat per gegeven. Ledenkorting (Gegenrecht) is **afgeleid van de eigenaar** en zo gemarkeerd; ze staat niet in de bronnen.

## b) Bestaande apps: wat ik overnam (v3)

*Uit mijn kennis van deze apps, niet in deze sessie nagelopen (de apps zelf kon ik niet gebruiken). Zie ook AUDIT.md.*

| App | Sterk | Overgenomen in Huttenkaart v3 |
|---|---|---|
| komoot | routeplanner met hoogteprofiel, kleur per moeilijkheid, "Highlights" onderweg, GPX | hoogteprofiel per etappe met ferrata in warme kleur; lunchplekken en toppen als "highlights" langs de route; GPX per dag met waypoints |
| Outdooractive / alpenvereinaktiv | hutten en tochten in één kaart, filters, clubhutpagina's, Tourenplaner met etappes | lagen aan/uit; filters op graad, uren en hoogtemeters; link naar de officiële Alpenverein-/SAC-hutpagina (via Wikidata-id); dagplanning links |
| Bergfex | tijd, hoogtemeters en hoogste punt prominent, liften/bergbanen per gebied | cijferregel per etappe (tijd · km · ↑ ↓ · top); liften als laag en als optie per etappe |
| Mapy.com | heldere topokaart, route slepen, toeristische lagen | via-punten in het plan (wandelvariant kiezen); topo-ondergrond |
| PeakVisor | toppen herkennen en als doel kiezen | toppen als laag en als optioneel doel per etappe of als dag vanuit de hut |
| HutHop / hut-reservation.org | hutten vinden en boeken, beschikbaarheid | per hut boekingssysteem, links en een eigen bijgehouden boekingslijst met tijdlijn (geen scraping van beschikbaarheid) |
| Mountain Beat / bookatrekking | complete meerdaagse tochten met startpunt, dagindeling, boekingen | generator vanaf een gerangschikt toegangspunt, lus of lineair met terugweg, boekingslijst, kosten en een PDF-reisgids |

Wat geen van deze apps (voor zover ik weet) zo doet en hier de kern is: een **generator over de hele Alpen** met
ferrata-graadfilter, **doorgang vs. extra**-ferrata's met wandelalternatief, **sneeuw- en gletsjeradvies** per etappe,
en een **compleetheidsrapport** per club.

## c) Databronnen v3 (hele Alpen)
Zie `docs/ALPEN-DATA-ONDERZOEK.md` (onderzoek) en `docs/DATA.md` (formaat). Gecontroleerd in deze sessie:
- Geofabrik weigert deze cloudomgeving (connection reset); openstreetmap.fr-landsextracten wel (13 MB/s). In Actions: Geofabrik.
- Wikidata: 2245 berghutten in de Alpen-bbox; P127 (eigenaar) 1068×, P5757 DAV-hut-ID 646×, P5759 ÖAV-hut-ID 588×,
  P5761 SAC-ID 223×, OSM-id's ~590×. Formatter-URL's (clubpagina's) opgehaald.
- Wikipedia-API weigert dit gedeelde IP (rate-limit): niet gebruikt.
- Transitous (MOTIS 2): CORS open; voorwaarden: open-source, niet-commercieel, bronvermelding, weinig verzoeken;
  dienstregeling ~12 dagen vooruit (gemeten).
- Natural Earth landsgrenzen (publiek domein) voor het rapport.
