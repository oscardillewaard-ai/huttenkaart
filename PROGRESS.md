# PROGRESS

Begint een sessie met "ga verder": lees dit bestand en ga verder bij het eerste punt onder "Nog te doen".
Opdracht (30 nov 2026): hele Alpen, PC-first, generator zoals Mountain Beat; zie AUDIT.md en docs/ALPEN-DATA-ONDERZOEK.md.
Branch: `ccr-2d4cfe75-8rz8ti` → pull request naar `main`.

## Afspraken van Tarapp (gelezen in `oscardillewaard-ai/Tezt`, `public/sportagenda/`)
Geen buildstap/frameworks/CDN; localStorage `huttenkaart.v1` (nooit wijzigen) + `huttenkaart.sync` (buiten back-up);
network-first `sw.js` (`no-cache`, eigen origin, eigen caches `huttenkaart-*`), `updateViaCache: 'none'`, `reg.update()`
bij terugkomen, herladen pas als niets open staat; release = `APP_VERSION` + `CACHE` + `CHANGELOG` (test bewaakt);
geen trek-omlaag-om-te-verversen. Nieuw: datategels in een aparte cache `huttenkaart-data` met plafond (160 bestanden),
zodat de gedeelde opslag van het domein klein blijft.

## Afwijkingen van het onderzoek (met reden)
- **Lokaal openstreetmap.fr-landsextracten i.p.v. Geofabrik "Alps"**: Geofabrik weigert deze cloudomgeving. Beieren,
  Slovenië en Liechtenstein staan daar niet: lokaal alleen hun hutten via 5 kleine Overpass-vragen (`aanvul-overpass.mjs`),
  dus lokaal geen paden daar. De workflow in Actions gebruikt wél Geofabrik Alps (alles compleet).
- **Hoogte: Terrarium z13 i.p.v. Copernicus GLO-30**: al in gebruik, geen GeoTIFF-lezer nodig, gemeten mediaan 4–10 m.
- **Onbekende ferrata-graad blijft onbekend** (CLAUDE.md); "graad van de rest van de ferrata" (`fa`) alleen bij opt-in.
- **Routering in de browser** op tegels (eigen Dijkstra) i.p.v. BRouter (geen ferrata-graadlimiet in BRouter; zie tools/brouter).
  Het vooraf berekende netwerk (8 profielen) is releaseproduct + kaartlaag; de generator rekent exact op de tegels.
- **PMTiles zonder alle wandelpaden**: die staan al in de graaftegels (t/) en zouden ~500 MB dubbel zijn. Lagen: hutten,
  ferratas, gletsjers, netwerk, liften. Eigen MVT/PMTiles-schrijver, gecontroleerd met de officiële `pmtiles`-lezer.
- **Clubreferentie**: Wikipedia weigert dit IP; Wikidata (P127/P5757/P5759/P5761) is de onafhankelijke referentie.
- **refuges.info niet samengevoegd** (licentie CC BY-SA vs ODbL): alleen het id als link via Wikidata.

## Pipeline (tools/alpen/, volgorde)
1. `python3 -I tools/alpen/extraheer.py tmp/alpen <pbf…>` (pyosmium; ~20 min voor 4,4 GB)
2. `node tools/alpen/punten.mjs` · 3. `ferratas.mjs` · 4. `tegels.mjs` (~3 s/tegel) · 5. `afronden.mjs`
6. `netwerk.mjs` + `netwerk-kaart.mjs` · 7. `rapport.mjs [--vorige …]` · 8. `pmtiles.mjs` + `geojson.mjs`
9. `bootstrap.mjs maak` (alleen als de bootstrap-tegels in git ververst moeten worden)

## Gecontroleerd (zelf gedraaid)
- Hele Alpen lokaal gebouwd: 6419 hutten (4299 bemand, 6045 aan de graaf), 1467 ferrata's, 4655 liften, 383 tegels,
  ~265.000 netwerkverbindingen per profiel. Compleetheid: SAC 157 %, DAV 119 %, ÖAV 95,7 %, AVS 118 % (alle ≥ 95 %).
- `npm test`: 60 unit-tests groen (op de echte data én op alleen de bootstrap-data), lint schoon.
- `node tests/e2e.mjs`: groen op pc (1440×900) en telefoon: Rosengarten 5 dagen lus, 4 dagen lineair,
  wandelvariant; Dachstein 4 dagen lus, 5 dagen lineair; doorgang/extra, lunch, boekingslijst, kosten, GPX, PDF-gids,
  ov-terugweg (Transitous), opslaan na herladen, vergelijken, lagen, eigen graad, geen consolefouten; sinds v4 ook de
  werkwijze: voorstellen bekijken/bladeren/naast elkaar, zoekvraag wijzigen en terug, dagen en nachten doorlopen,
  nacht vervangen en extra nacht invoegen met ongedaan maken, lege staten.
- Ferrata-routes vergeleken met ruwe Overpass-geometrie (fixtures): ≥ 90 % van elk stuk binnen 15 m.

## Validatie (docs/VALIDATIE.md)
Gepubliceerde etappes (40, met bron-URL's), bewegwijzerde routes (OSM-relaties) en een massatest over alle regio's.
Gevonden en opgelost: gezekerde paden (Berliner Höhenweg 39 → 9,8 km), hoogtemeters (+19 % → +5 %), eenrichting,
ferrata-tijd van losse ferrata's (nu met opgeteld stijgen/dalen: Bocchette/Ramsauer van de helft te kort naar binnen
de bronnen), instap/uitstap = echte uiteinden van de OSM-lijn in plaats van laagste/hoogste punt.

## UI-review en werkwijze op de pc (v4)
Gerenderd bekeken op 1440×900, tablet en iPhone 13 (Playwright), alle staten (leeg, laden, voorstellen, tocht, etappe,
hut, dialogen, offline). Grootste knelpunt was de werkwijze: voorstellen stonden onder een lang formulier, niet op de
kaart, en kiezen betekende telkens wisselen van tabblad. Aangepast:
- Na zoeken: samenvatting van de zoekvraag + voorstellen (formulier dicht, *Wijzig* opent het en *Terug naar de
  voorstellen* zonder opnieuw te rekenen). Voorstellen als gekleurde, genummerde lijnen op de kaart; muis erboven
  benadrukt, klikken klapt uit (met "Waarom deze tocht"), ← → bladert, *Naast elkaar* zet ze in een tabel met kies-knop.
  Per voorstel staafjes met de uren per dag (balans in één oogopslag). Score heet nu "87/100" met uitleg.
- Tocht: vaste werkbalk, terug naar de voorstellen, ← → en 1–9 door de dagen, knoppen ‹ › in de detailkop (dagen of
  nachten), vanuit een etappe naar de hut van die nacht, dag onder de muis benadrukt op de kaart.
- Plan aanpassen: hut op de kaart → *Vervang nacht N* (dichtstbijzijnde nachten) of *Extra nacht* op de plek met de
  kleinste omweg; via-punten schuiven mee; *Ongedaan maken* in de melding.
- Kaart: overige hutten, paden en ferrata's gedimd zodra er een tocht of voorstellen staan; ferrata-punten als ▲ (waren
  oranje rondjes, net als particuliere hutten); vaste legenda; inzoomen op de route zelf in plaats van het rekengebied.
- Leesbaarheid: ferrata-pillen getint met donkere tekst (wit op B-oranje was 2,3:1, op C-rood 4,4:1; nu ≥ 10:1), alle
  nieuwe kleurparen ≥ 4,5:1 nagerekend; lijn-iconen in plaats van emoji in de dagplanning; "private" → "Particulier";
  datums in de boekingslijst leesbaar; lege staten met een vervolgstap; foutmelding in gewone taal met *Opnieuw*.
- Telefoon: tabnamen breken niet meer af; inzoomen houdt rekening met het detailvenster.
Niet gedaan (bewust): donkere modus (de topokaart blijft licht), panelen versleepbaar maken.

## Niet gecontroleerd (aanname)
- De workflow Alpen-data in GitHub Actions (nog nooit gedraaid; schijf/tijd geschat op ~10 GB en ~1 uur).
- Echte iPhone/Android; GitHub Pages-limiet met ~600 MB data (onder de 1 GB, niet getest).
- Ferrata-tempo, sneeuwgrenzen, kosten en het boekingsadvies zijn eigen schattingen/vuistregels (zo gemarkeerd).

## Voor Oscar
1. PR samenvoegen; daarna **Actions → Alpen-data → Run workflow** voor de eerste volledige release (tot dan draait de site op
   de bootstrap-data: hutten overal, routes alleen rond Rosengarten en Dachstein).
2. ~~Licentie~~: gedaan, code MIT (`LICENSE`), data ODbL (voorwaarde van Transitous: open-source code).
3. Vul `public/data/boeking.json` aan (hut-reservation-id's, boekingsstart, prijzen) voor je eigen hutten.

## Nog te doen
Niets verplichts. Ideeën: echte paden-PMTiles als de Pages-limiet het toelaat; refuges.info als aparte laag; komoot-achtige
foto's/highlights (geen open bron gevonden).
