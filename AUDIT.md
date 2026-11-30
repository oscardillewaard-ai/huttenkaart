# AUDIT: Huttenkaart v2 (stand 30 nov 2026, vóór de ombouw)

Labels: **[G]** = zelf gecontroleerd in deze sessie (code gelezen, gemeten of gedraaid), **[A]** = aanname/niet gecontroleerd.
Elk bezwaar heeft een vervolgstap; die staat in de kolom "Besluit" en is in deze ombouw uitgevoerd (zie PROGRESS.md).

## Samenvatting
De bestaande app is netjes gebouwd: een eigen router in de browser die de ferrata-graad echt toetst, eerlijk "onbekend"
toont, geen gesloten bronnen scrapet, en de Tarapp-afspraken voor opslag/updates volgt. De zwakke plekken zitten in
**schaal en databron** (twee losse vakjes uit Overpass, geen hele Alpen), **hutkwaliteit** (eigenaar bij ~80 % onbekend,
Almhütten als slaapplek) en **wat er ontbreekt** (toegangspunten, liften als optie, lunch, terugweg, boeking, kosten,
PDF, pc-indeling). Besluit: rekenkern (graaf/Dijkstra/graden/tijd/opslag/sync) behouden en uitbreiden; databouw,
hutrecords, generator-invoer en UI vervangen.

## 1. Data en bronnen
| Bevinding | Bewijs | Besluit |
|---|---|---|
| ✅ Geen scraping van gesloten bronnen. hut-reservation.org alleen als algemene link; klettersteig.de/Outdooractive niet gebruikt. | [G] grep over `public/ tools/ proxy/ scripts/`; RESEARCH.md | Behouden. Deeplink per hut alleen via handmatige ID-lijst (`data/boeking.json`). |
| ⚠️ Databouw via **Overpass per vakje** (bbox 0,6°×0,3°). Onderzoek adviseert PBF lokaal; Overpass is niet bedoeld voor maandelijkse bulk. | [G] `tools/bouw/bronnen.mjs` | Vervangen door PBF-pipeline (Geofabrik Alps in Actions; lokaal openstreetmap.fr-extracten omdat Geofabrik hier geblokkeerd is [G]). |
| ⚠️ **Alleen 2 gebieden**, geen hele Alpen; grenzen van een vakje snijden tochten af. | [G] `data/regios.json` | Tegelgraaf (0,25°-tegels) voor de hele Alpen, in de browser op aanvraag samengevoegd. |
| ❌ **Eigenaar onbekend** bij 102/126 hutten (Rosengarten) en 66/84 (Dachstein) → Gegenrecht en clubtelling grotendeels "onbekend". | [G] telling op `huts.json` | Eigenaar ook uit `operator`, `owner`, Wikidata P137/P127 en een clublijst-koppeling (naam + ligging) met herkomst per veld. |
| ❌ **Almhütten als overnachtingshut**: Dachstein 29/84 "hutten" heten *Alm*; het onderzoek waarschuwt hiervoor (Tirol ~300). | [G] telling; [G] onderzoek | Aparte klasse *eten* (lunchstop) met regel: Alm/Malga/Baita zonder slaapplaatsen/clubeigenaar = eten, tenzij bewijs van bedden. |
| ⚠️ **Licenties gemengd**: refuges.info (CC BY-SA) wordt ín het OSM-hutrecord (ODbL) samengevoegd. Onderzoek: aparte laag. | [G] `hutten.mjs` | refuges.info als aparte laag/bestand, alleen gekoppeld via id (`ref:refuges.info`) en eigen attributie. |
| ⚠️ Wikidata maakt nieuwe hutten aan bij ≤120 m geen OSM-buur → dubbelen bij slecht geplaatste punten. | [G] code | Koppelen volgens onderzoek: harde sleutels → ≤300 m + naamgelijkenis ≥0,85 + Δhoogte ≤100 m; twijfel naar review-CSV. |
| ✅ Herkomst en datum per veld (`bron.*`, `datum.*`), "onbekend" in plaats van verzinnen. | [G] | Behouden en uitbreiden (`check_date`, "laatst gecheckt"). |
| ⚠️ Hoogte: Terrarium z13, mediaan |DEM − OSM-ele| bij hutten 10 m (Rosengarten) / 4 m (Dachstein), p90 47/23 m (deels door snap-afstand). Een `null`-hoogte geeft `NaN` in `omhoogOmlaag`. | [G] meting | Terrarium behouden (afwijking van "Copernicus GLO-30": geen GeoTIFF-afhankelijkheid nodig, kwaliteit gemeten voldoende); null-gat dichten; gladmaken behouden. |
| ⚠️ Toegangspunten: parkeer/ov/lift bestaan als POI maar zonder rangschikking, lift-dalstation niet herkend. | [G] `bouw.mjs` | Toegangspunten met soort, lift-dal/berg uit hoogte, looptijd naar eerste hut, score. |

## 2. Routering en graden
| Bevinding | Bewijs | Besluit |
|---|---|---|
| ✅ **Graad-filter werkt**: ferrata wordt aan de ferrata-graad getoetst, niet aan T (eerdere bug opgelost); onbekend = alleen met opt-in. | [G] `graaf.js:boogToegestaan`, 46 unit-tests groen | Behouden. |
| ✅ **Omrekening via_ferrata_scale → A–F klopt** met het onderzoek: 1=A … 6=F, 0 = lichter dan A ("A−"), `2+` = B/C, letters en `K3` worden gelezen, `3;4` → zwaarste. | [G] `graad.js`, `graad.test.mjs` | Behouden; origineel (`via_ferrata_scale` tekst) voortaan óók bewaren en tonen. |
| ✅ Route loopt écht over de ferrata: vergelijking tegen ruwe OSM-geometrie (100 % in combi C, 0 % in wandelprofiel). | [G] `routering.test.mjs` | Test behouden, opnieuw draaien op de nieuwe data. |
| ⚠️ "Onbekende graad erven van buur met dezelfde naam" is een aanname; wordt gemarkeerd (`fi`). | [G] | Behouden, in UI als "afgeleid" getoond. |
| ⚠️ Huttennetwerk wordt in de browser per gebied berekend en als **luchtlijnen** getekend (zie schermafdruk). | [G] schermafdruk 1440 px | Vooraf berekend netwerk per profiel (pipeline) met echte lijnen; browser rekent alleen de gekozen tocht. |
| ⚠️ Generator start bij een willekeurige hut/punt, niet bij een gerangschikt toegangspunt; geen liften, lunch, toppen, periode. | [G] `generator.js` | Generator v2 (zie PROGRESS). |
| ❌ Geen gletsjer- of ladderkenmerk op bogen. | [G] `docs/DATA.md` | Bogen krijgen `gl` (m gletsjer) en `ld` (ladder). |

## 3. Tijden en hoogtemeters
- ✅ DIN 33466/DAV correct: 4 km/u, 300 hm/u op, 500 hm/u af, max + ½·min. [G] `tijd.js`, `tijd.test.mjs`.
- ⚠️ De formule wordt over de totale etappe toegepast in plaats van per deelstuk; bij etappes met lange vlakke én steile delen geeft dat een te lage tijd. [G] `padStats`. → Per stuk (klim/daal/vlak-segmenten) optellen.
- ⚠️ Ferrata-tempo (350→120 hm/u naar graad) is een eigen aanname zonder norm. [G] → Behouden, in UI expliciet "schatting".

## 4. UI (pc en telefoon)
- ❌ PC: de telefoonindeling wordt uitgerekt (onderbalk over 1440 px, paneel als bottom sheet); geen dagplanning links, geen detailkolom. [G] schermafdruk.
- ✅ Telefoon: getest op 390 px met 22 e2e-controles. [G] (vorige sessie, opnieuw te draaien).
- ⚠️ Lagen: geen liften-, ov- of gletsjerlaag als aparte schakelaar; paden alleen per gebied. → Nieuwe lagen.

## 5. Performance
- ⚠️ Per gebied ~3,9 MB JSON-graaf (gzip ~1 MB [A]); voor de hele Alpen als één bestand onhaalbaar. → Tegels laden op aanvraag.
- ✅ Rekenwerk in een Web Worker. [G] `werker.js`.

## 6. Tarapp-regels
- ✅ `huttenkaart.v1` en `huttenkaart.sync` gescheiden; network-first `sw.js` met `no-cache`, alleen eigen origin en eigen caches (`huttenkaart-`); `updateViaCache: 'none'`, `reg.update()` bij terugkomen, herladen pas als niets open staat; versie-ritueel met test. [G] code + `versie.test.mjs`.
- ⚠️ Tarapp zelf wist bij activeren álle caches van het domein (`k !== CACHE`); Huttenkaart doet het netter (alleen `huttenkaart-`). [G] Tezt `public/sportagenda/sw.js`. Behouden zoals het is.
- ⚠️ De service worker cachet elk opgehaald databestand. Met de hele Alpen kan de cache flink groeien (gedeelde origin!). → Alleen app-shell + bezochte tegels, met een plafond.
- ⚠️ CLAUDE.md zegt "pull request naar main"; workflows en deploy kloppen daarmee. [G]

## 7. Overig
- De repo `oscardillewaard-ai/huttenkaart2` bestaat ook (gepusht vandaag 04:15) [G via repo-lijst]; ik heb die niet bekeken en werk alleen in `huttenkaart`.
- Transitous (ov-planner) is bruikbaar vanuit de browser (CORS open) [G], met voorwaarden: open-source code, niet-commercieel, bronvermelding, weinig verzoeken. → Alleen op knopdruk; licentie: zie "Voor Oscar" in PROGRESS.
