# Validatie: kloppen de routes?

Drie onafhankelijke toetsen, alle drie opnieuw te draaien met de scripts in `tools/valideer/`. Gedraaid op
30 november 2026 met de volledige Alpen-data (OSM-extract van eind november 2026).

| Toets | Wat | Uitkomst |
|---|---|---|
| Gepubliceerde etappes | 40 etappes van 6 bekende tochten nagebouwd, vergeleken met 1–4 bronnen per etappe | 38/40 gerouteerd, 116/128 maten binnen de marge |
| Bewegwijzerde routes | etappes tussen hutten langs OSM-routerelaties (Via Alpina, Höhenwege, GR …) | 714 etappes langs 136 routes; mediaan 83 % op de officiële route; 0 keer een duurdere route dan het officiële traject |
| Massatest | tochten genereren in alle regio's met 6 profielen, elke tocht tegen ruim 25 regels | 174 runs (29 regio's × 6 profielen), 609 tochten, 0 fouten |

## 1. Gepubliceerde etappes (`tools/valideer/etappes.mjs`)
Referenties in `tests/referenties/etappes.json`: per etappe de getallen letterlijk van de pagina, met bron-URL
(bookatrekking, tirol.at, bergwelten, Moon Honey, komoot, wikivoyage, bergsteigen.com, bergzeit, via-ferrata.de …).
We zoeken beide hutten op naam, routeren met het profiel van de tocht (de lichtste graad zonder grote omweg, zoals een
wandelaar kiest) en vergelijken met de spreiding van de bronnen.

Marge: afstand ±20 %, hoogtemeters ±max(150 m, 25 %), tijd ±30 %. Bronnen rekenen met verschillende formules en
soms met pauzes; ook onderling verschillen ze tot 30 %.

| Tocht | Etappe | km ons (bronnen) | ↑ ons (bronnen) | ↓ ons (bronnen) | tijd u ons (bronnen) | Opmerking |
|---|---|---|---|---|---|---|
| Stubaier Höhenweg | Starkenburger Hütte → Franz-Senn-Hütte | 15,5 (15–15,5) ✅ | 629 (530–690) ✅ | 722 (610–772) ✅ | 5,8 (6,7–7) ✅ |  |
| Stubaier Höhenweg | Franz-Senn-Hütte → Neue Regensburger Hütte | 9,2 (9–9,2) ✅ | 644 (600–603) ✅ | 503 (468–480) ✅ | 4,3 (4–4,6) ✅ |  |
| Stubaier Höhenweg | Neue Regensburger Hütte → Dresdner Hütte | 12,4 (13–13,5) ✅ | 919 (930–1.033) ✅ | 899 (910–1.008) ✅ | 6,4 (6,6–7) ✅ | over de Grawagrubennieder |
| Stubaier Höhenweg | Dresdner Hütte → Sulzenauhütte | 4,6 (5–5,2) ✅ | 432 (410–419) ✅ | 547 (510–534) ✅ | 3,1 (2,9–3) ✅ | over het Peiljoch |
| Stubaier Höhenweg | Sulzenauhütte → Nürnberger Hütte | 4,6 (4,4–4,5) ✅ | 477 (440–461) ✅ | 390 (340–364) ✅ | 3 (2,8–4) ✅ | over het Niederl |
| Stubaier Höhenweg | Nürnberger Hütte → Bremer Hütte | 5,8 (5,8–6) ✅ | 611 (540–642) ✅ | 476 (410–516) ✅ | 3,7 (3,2–4) ✅ |  |
| Stubaier Höhenweg | Bremer Hütte → Innsbrucker Hütte | 10,5 (9,5–10,4) ✅ | 858 (680–839) ✅ | 903 (730–886) ✅ | 6 (5,6–7) ✅ |  |
| Berliner Höhenweg | Karl-von-Edel-Hütte → Kasseler Hütte | 13,2 (12,6–13,1) ✅ | 768 (540) ⚠️ | 821 | 6 (6) ✅ | gezekerd 457 m |
| Berliner Höhenweg | Kasseler Hütte → Greizer Hütte | 9,6 (9,7–9,8) ✅ | 770 (670) ✅ | 721 | 5,3 (4,5–5) ✅ | zonder omweg pas met T5, gezekerd 130 m; Lapenscharte |
| Berliner Höhenweg | Greizer Hütte → Berliner Hütte | 10,8 (8,8–10,8) ✅ | 1.072 (1.010) ✅ | 1.257 (400) ⚠️ | 7,4 (5,5–6,5) ✅ | zonder omweg pas met T5, gezekerd 137 m; Mörchenscharte |
| Berliner Höhenweg | Berliner Hütte → Furtschaglhaus | 8,5 (8–8,7) ✅ | 1.175 (1.080) ✅ | 922 | 6,8 (5–5,5) ✅ | gezekerd 321 m; Schönbichler Scharte 3060 m |
| Berliner Höhenweg | Furtschaglhaus → Friesenberghaus | 13,9 (13,8–18,5) ✅ | 712 (1.050) ⚠️ | 529 | 5,7 (5,5–7,5) ✅ | via Schlegeisspeicher en Olpererhütte; bronnen verschillen sterk in km |
| Berliner Höhenweg | Friesenberghaus → Gamshütte | 14,8 (14–16,6) ✅ | 626 (560) ✅ | 1.179 | 6,3 (6,5) ✅ |  |
| Rosengarten / Schlern (bookatrekking, Moon Honey) | Schlernhaus - Rifugio Bolzano → Plattkofelhütte - Rifugio Sasso Piatto | 12 (12) ✅ | 553 (460) ✅ | 705 (590) ✅ | 4,9 (4,8) ✅ | via Roterdspitze en Palaciakamm |
| Rosengarten / Schlern (bookatrekking, Moon Honey) | Plattkofelhütte - Rifugio Sasso Piatto → Rifugio Antermoia | 8,2 (8,4) ✅ | 673 (660) ✅ | 473 (470) ✅ | 4,2 (4) ✅ |  |
| Rosengarten / Schlern (bookatrekking, Moon Honey) | Kölner Hütte - Rifugio Fronza alle Coronelle → Rifugio Roda di Vael | 5 (5,4) ✅ | 184 (160) ✅ | 219 (200) ✅ | 1,8 (2,5) ✅ |  |
| Rosengarten / Schlern (bookatrekking, Moon Honey) | Rifugio Roda di Vael → Rifugio Vajolet | 6,1 (8,8) ⚠️ | 424 (430) ✅ | 473 (480) ✅ | 3,1 (3,8) ✅ | via Malga Vael en Rifugio Preuss |
| Rosengarten / Schlern (bookatrekking, Moon Honey) | Rifugio Vajolet → Grasleitenhütte - Rifugio Bergamo | 4,2 (4,2) ✅ | 440 (360) ✅ | 464 (430) ✅ | 2,9 (2,8) ✅ | via Passo Principe |
| Rosengarten / Schlern (bookatrekking, Moon Honey) | Kölner Hütte - Rifugio Fronza alle Coronelle → Rifugio Vajolet | 4 (4) ✅ | 357 (340) ✅ | 444 (440) ✅ | 2,6 (2,8) ✅ | via Passo delle Coronelle (T3 met kabels) |
| Rosengarten / Schlern (bookatrekking, Moon Honey) | Rifugio Vajolet → Rifugio Negritella | 4,7 (4,9) ✅ | 80 (120) ✅ | 337 (370) ✅ | 1,6 (1,9) ✅ |  |
| Rosengarten / Schlern (bookatrekking, Moon Honey) | Rifugio Negritella → Kölner Hütte - Rifugio Fronza alle Coronelle | 8,4 (6,3) ⚠️ | 573 (700) ✅ | 230 (350) ✅ | 3,5 (4,3) ✅ |  |
| Rosengarten / Schlern (bookatrekking, Moon Honey) | Rifugio Re Alberto Primo - Gartlhütte → Tierser Alpl Hütte - Rifugio Alpe di Tires | 6,7 (6,4) ✅ | 591 (595) ✅ | 772 (753) ✅ | 4,4 (3,5) ✅ | via Vajolet, Passo Principe, Molignonpass |
| Rosengarten / Schlern (bookatrekking, Moon Honey) | Rifugio Paolina → Rifugio Re Alberto Primo - Gartlhütte | 6,3 (6,3) ✅ | 899 (735) ✅ | 389 (259) ✅ | 5 (3,5) ⚠️ | ferrata zoals bron; ferrata: Santner Klettersteig - Ferrata Passo Santner B/C; via Kölner Hütte en de Santner Klettersteig |
| Dachstein (komoot-hutroute, Salzkammergut) | Austriahütte → Guttenberghaus | 8,3 (7,2) ✅ | 1.002 (890) ✅ | 498 (400) ✅ | 5,5 (4,1) ⚠️ |  |
| Dachstein (komoot-hutroute, Salzkammergut) | Guttenberghaus → Simonyhütte | 14,1 (15,3) ✅ | 579 (560) ✅ | 522 (500) ✅ | 5,3 (6,2) ✅ |  |
| Dachstein (komoot-hutroute, Salzkammergut) | Simonyhütte → Adamekhütte | 7 (7,1) ✅ | 541 (360) ⚠️ | 553 (370) ⚠️ | 3,9 (4,2) ✅ | zonder omweg pas met T5 |
| Dachstein (komoot-hutroute, Salzkammergut) | Adamekhütte → Austriahütte | 11,2 (11,4) ✅ | 690 (500) ⚠️ | 1.246 (1.060) ✅ | 6,3 (6) ✅ | zonder omweg pas met T5 |
| Dachstein (komoot-hutroute, Salzkammergut) | Hofpürglhütte → Dachsteinsüdwandhütte | 12 (11) ✅ | 896 (850) ✅ | 731 (860) ✅ | 6 (5,5) ✅ |  |
| Dachstein (komoot-hutroute, Salzkammergut) | Guttenberghaus → Wiesberghaus | 13,3 (16) ✅ | 308 (185) ✅ | 580 (466) ✅ | 4,5 (5) ✅ |  |
| Alta Via 1 (Dolomieten) | Rifugio Biella - Seekofelhütte → Rifugio Fanes | 12,8 | 639 (565) ✅ | 903 | 5,6 (4,5) ✅ |  |
| Alta Via 1 (Dolomieten) | Rifugio Fanes → Rifugio Lagazuoi | 12,3 | 1.084 (1.070) ✅ | 445 | 6,2 (5) ✅ |  |
| Alta Via 1 (Dolomieten) | Rifugio Lagazuoi → Rifugio Nuvolau | 7,3 | 506 (635) ✅ | 697 | 4 (5,5) ✅ |  |
| Alta Via 1 (Dolomieten) | Pederü|Pederu → Scotoni | ❌ hut niet gevonden (0 × 1 kandidaten) | | | | |
| Alta Via 1 (Dolomieten) | Ütia de Scotoni - Scotoni-Hütte - Rifugio Scotoni → Rifugio Scoiattoli | 10,2 (12,2) ✅ | 676 (900) ✅ | 433 | 4,6 |  |
| Alta Via 1 (Dolomieten) | Rifugio Mario Vazzoler → Rifugio Bruto Carestiato | 9,1 (9,2) ✅ | 791 (550–640) ✅ | 694 | 5,2 (4) ✅ |  |
| Alta Via 1 (Dolomieten) | Rifugio Bruto Carestiato → Rifugio Sommariva al Pramperet | 12,9 (13,6) ✅ | 736 (450–500) ⚠️ | 690 | 5,5 (5) ✅ |  |
| Ferrata-etappes (hut tot hut) | Kölner Hütte - Rifugio Fronza alle Coronelle → Santnerpasshütte - Rifugio Passo Santner | 2,2 | 561 | 185 | 2,9 (2,5) ✅ | ferrata zoals bron; ferrata: Santner Klettersteig - Ferrata Passo Santner B/C; Santner Klettersteig (B/C) |
| Ferrata-etappes (hut tot hut) | Austriahütte → Guttenberghaus | 7,5 | 1.160 | 657 | 6,6 (6) ✅ | ferrata zoals bron; ferrata: naamloos A, Ramsauer Klettersteig C, naamloos B/C; Ramsauer Klettersteig (C); over de Ramsauer Höhenweg 5 u |
| Ferrata-etappes (hut tot hut) | Tuckett → Alimonta | ❌ geen route gevonden, ook niet tot T6 of ferrata B | | | | |
| Ferrata-etappes (hut tot hut) | Rifugio Alimonta → Rifugio Tommaso Pedrotti | 9,9 | 1.215 | 1.345 | 8,4 (3,5–4,5) ⚠️ | ferrata zoals bron; ferrata: Via ferrata delle Bocchette Centrali C; Bocchette Centrali (B); in 2025–26 tijdelijk gesloten volgens visittrentino. Informatief: tussen instap en uitstap ontwijkt de route de ferrata (omweg via het dal is goedkoper), dus niet te toetsen zonder de lijn van de ferrata; telt niet mee in de test. |

38/40 etappes gerouteerd; 116/128 maten binnen de marge.

Niet gerouteerd: Pederü (een berggasthof aan het eind van de weg, geen hut in onze data) en Tuckett → Alimonta
over de Bocchette Alte (zie ferrata-tijden). Buiten de marge (⚠️) gaat het vooral om hoogtemeters op etappes waar de
bronnen ongelabelde of onderling sterk verschillende getallen geven (Berliner Höhenweg), om varianten (de bron loopt
een andere route dan de snelste) en om de tijd van Paolina → Gartlhütte (ons 5,0 u, Moon Honey 3,5 u; wij tellen 899 m ↑ tegen 735 m, terwijl het
stuk Kölner Hütte → Santnerpasshütte los wél binnen de marge valt, +17 %).

**Wat dit liet zien en is opgelost** (commit `5fe82e3`, deze ronde):
- Berliner Höhenweg liep 39 km om in plaats van 9,8 km: korte gezekerde passages (graad 0/0+, kabel als leuning) waren
  in wandelmodus verboden. Nu: gezekerd pad, wandelbaar vanaf T3 (0) of T4 (0+), geen ferrata-dag.
- Hoogtemeters te hoog (gemiddeld +19 %): hoogtemodel vereffend over ~140 m met een drempel van 5 m; afwijking
  23 % → 16 %, scheefheid +19 % → +5 %. Invariant: ↑ − ↓ = hoogteverschil (unit-test).
- Eenrichtings-ferrata's (OSM `oneway`) werden tegen de richting in gelopen; nu verboden in de router (unit-test).
- Losse ferrata-tijd (detailpaneel) was op lange traverses de helft te kort; zie hieronder.

**Bekende afwijkingen (geen fout in de router)**
- AV1 zuid / bosrijke etappes: hoogtemeters nog te hoog, omdat het hoogtemodel een oppervlaktemodel is (boomkruinen).
- Simony-Hütte → Adamekhütte vraagt T5 volgens de OSM-tags; de bronnen noemen het een gewone etappe.
- Berliner Höhenweg: bronnen verschillen onderling sterk (Furtschaglhaus → Friesenberghaus 13,8–18,5 km).

## 2. Ferrata-tijden
Het ferrata-tempo is een eigen aanname (`public/js/tijd.js`, geen norm). Getoetst op twee niveaus.

**Hele etappe, hut tot hut, route over de ferrata gedwongen** (`viaFerrata` in de referenties):

| Etappe | Ons | Gepubliceerd | |
|---|---|---|---|
| Kölner Hütte → Santnerpasshütte (Santner, B/C) | 2,9 u | 2,5 u (bergwelten, 2×) | ✅ +17 % |
| Austriahütte → Guttenberghaus (Ramsauer, C) | 6,55 u | 6 u (bergwelten) | ✅ +9 % |
| Tuckett → Alimonta (Bocchette Alte) / Alimonta → Pedrotti (Bocchette Centrali) | niet te toetsen | 5¾–6¼ u / 3½–4½ u | zie onder |

Op etappeniveau rekent de router per boog met de echte (vereffende) hoogtemeters; dat klopt binnen de marge.

**Losse ferrata** (detailpaneel en doorgang): rekende alleen met het netto hoogteverschil (hoogste − laagste punt). Op
een traverse met tussenklimmen is dat veel te weinig. Nu krijgt elke ferrata in de data ook het opgetelde stijgen en
dalen (`op`/`af`, uit de bogen van de graaf; zie `docs/DATA.md`):

| Ferrata | Oud | Nieuw | Gepubliceerd (alleen de ferrata) |
|---|---|---|---|
| Bocchette Centrali | 1,0 u | 2,8 u | 2 u (bergsteigen.com) – ~4 u (campigliodolomiti.it) ✅ |
| Bocchette Alte | 1,8 u | 5,0 u | 4½ u (bergsteigen.com) – 6–8 u (campigliodolomiti.it) ✅ |
| Ramsauer Klettersteig | 1,05 u | 2,1 u | 2 u (bergsteigen.com) – 2½ u (schladming-dachstein.at) ✅ |
| Santner Klettersteig | 1,9 u | 2,3 u | 2 u (bergsteigen.com); stijgen ons 472 m, bron 480 m ✅ |
| Laurenzi | 1,0 u | 1,6 u | 2½ u (bergsteigen.com) — nog te snel |
| Masarè | 0,2 u | 0,35 u | 1¾–2 u — OSM kent maar 463 m ferrata (bron: 160 m klimmen) |
| Schulter (Dachstein) | 0,6 u | 0,65 u | 1–2 u — OSM-lijn korter dan de bron (0,5–0,6 km, 250 m) |

Santner en Ramsauer staan als unit-test in `tests/validatie.test.mjs`, net als de invariant op − af = netto.

**Instap en uitstap** waren het laagste en hoogste punt van de ferrata. Bij een traverse ligt dat punt soms midden op
de kam (Ramsauer: de "uitstap" lag halverwege, de gedwongen route liep maar over een deel, graad B). Nu zijn het de
laagste en hoogste **echte uiteinden** van de OSM-lijn (194 van de 1467 ferrata's verschoven); de Ramsauer-etappe loopt
nu over de hele ferrata (C).

**Nog open:** bij de twee Brenta-etappes ontwijkt de route tussen de via-punten de ferrata zelf (omlaag naar Brentei
en weer omhoog is volgens het model goedkoper), waardoor Alimonta → Pedrotti 9,9 km en 8,4 u wordt. Om de hele ferrata
te dwingen is de lijn van de ferrata nodig, niet alleen de uiteinden. Daarom tellen ze als *informatief* (wel in het
rapport, niet in de test). In de app kwam dit in de massatest niet voor: de generator legt de via-punten op de
ferrata-bogen van de eigen route, en de regel "ferrata-dag blijft ferrata-dag bij herberekenen" gaf 0 fouten in 609
tochten.

**Gesloten ferrata's** (volgens de bronnen, 2025–26): Bocchette Centrali tijdelijk dicht (visittrentino.info), Masarè
"gesperrt" (seiseralm.it), Schulter-Klettersteig "Sperre" sinds 1 mei 2026 (salzkammergut.at), Laurenzi volgens een
gebruikersrecensie dicht wegens slechte verankering. Dat staat niet in open data; de app waarschuwt in het algemeen om
de staat vooraf te controleren.

## 3. Bewegwijzerde routes (`tools/valideer/relaties.mjs`)
Hutten binnen 150 m van een OSM-routerelatie (route=hiking), in routevolgorde. Per opeenvolgend paar berekenen we
onze route en meten welk deel binnen 40 m van de officiële route ligt. Een lage overlap is niet altijd fout (een
kortere variant mag), dus daarnaast een optimaliteitstoets: we routeren óók over de officiële route en kijken of die
volgens ons eigen model sneller is dan wat de router koos. Zo ja, dan is er iets mis met de router.

Profiel per etappe: kandidaten wandelen T4, T6 en ferrata B + T6 (geen gletsjers); we nemen de lichtste zonder grote
omweg (≤ 1,3 × de snelste tijd en ≤ 1,5 × de kortste afstand). 136 routes uit OSM (Via Alpina, Zentral-/Nord-/
Südalpenweg, Höhenwege, Adlerweg …).

- **714 etappes**, 708 gerouteerd. Niet gerouteerd: 6 vanaf de Rauhekopfhütte (alleen over gletsjer bereikbaar).
- **Overlap**: mediaan 83 %; 430 etappes (61 %) liggen voor ≥ 70 % op de officiële route.
- **Optimaliteit**: bij 686 etappes valt het officiële traject binnen het profiel. In **0** gevallen is onze route
  volgens ons eigen tijdmodel duurder dan het officiële traject. Een lage overlap betekent dus: wij kiezen een even
  snelle of snellere variant (vaak een dal- of almweg naast een panoramaroute), niet een fout in de router.
- Van de 278 etappes met < 70 % overlap valt bij **22** het officiële traject buiten elk profiel (gletsjer of T5/T6):
  Kürsingerhütte → Neue Prager Hütte (Venediger, ons 103,6 km om de gletsjer heen tegen 9,6 km), Rupertihaus →
  Zittelhaus, Adamekhütte → Simonyhütte (T6 volgens OSM). Zonder toestemming voor gletsjers loopt de router er terecht
  omheen; de generator stelt zulke omwegen niet voor (max. uren per dag).

| Route | Etappes met ≥ 70 % / totaal | Mediaan overlap |
|---|---:|---:|
| Zentralalpenweg 02 | 91/177 | 73 % |
| Via Alpina | 77/127 | 81 % |
| Nordalpenweg 01 | 60/99 | 84 % |
| Zentralalpenweg 02A | 19/51 | 26 % |
| Via Alpina Yellow | 30/44 | 82 % |
| Lechtaler Höhenweg | 19/29 | 95 % |
| Via Alpina Purple | 17/22 | 94 % |
| Adlerweg | 15/19 | 95 % |
| Zentralalpenweg 02B (Sonnblick – Alte Prager Hütte) | 9/15 | 78 % |
| Berliner Höhenweg | 9/11 | 100 % |
| Stubaier Höhenweg | 9/11 | 96 % |
| Wiener Höhenweg | 5/8 | 97 % |
| Karnischer Höhenweg 403 | 6/7 | 94 % |
| Südsteirischer Höhenweg 560 | 6/7 | 72 % |
| Dachsteinrundwanderweg | 5/6 | 100 % |
| Südalpenweg 03 | 5/6 | 90 % |

(Routes met minstens 6 etappes; het volledige rapport maakt `relaties.mjs --md`.) Opvallend laag is de
Zentralalpenweg 02A (26 %); ook daar is het officiële traject volgens ons model nergens sneller. Waarom wij elders
lopen, is nog niet per etappe nagekeken.

## 4. Massatest (`tools/valideer/massatest.mjs`)
Per regio (`data/regios.json`) zes profielen: wandelen T3 lus 4 dagen, wandelen T4 lineair 5, combinatie C lus 5
(begin september), ferrata D lus 4, combinatie B met liften lineair 3, combinatie C met gletsjers en bivaks lus 4.
Elke voorgestelde tocht wordt opnieuw uitgerekend zoals de app hem opslaat en getoetst (`controleer()` in het script):
- opzet: juiste aantal etappes, elke nacht een andere hut, start bij een parkeerplaats/ov-halte/lift, lus eindigt bij
  de start, lineair eindigt ≥ 3,9 km verder;
- route: aaneengesloten van start tot doel, geen boog buiten het profiel (ferrata aan de ferrata-graad, paden aan de
  T-graad), geen eenrichting tegen de richting in, geen lift of gletsjer zonder toestemming, wandeltocht zonder ferrata;
- cijfers: geldig, binnen max. uren (+0,25 u), hoogtemeters (+30 m) en hoogte (+30 m), ↑ − ↓ = hoogteverschil,
  herberekend = voorstel (tijd ±10 %, ferrata-dag blijft ferrata-dag);
- extra's: doorgang en ferrata-extra binnen de graad, lunch ≤ 10 min omweg en niet bij de eigen hut, liftoptie alleen
  met winst, wandelalternatief aaneengesloten en met minder ferrata, toppen < 4 u heen en terug;
- hutten: bekend, bemand (tenzij bivaks mogen), niet dicht in de periode, niet boven de max. hoogte.

Uitkomst (30 november 2026): **174 runs, 609 tochten, 0 fouten.** 17 runs leverden geen voorstel; de generator
legt dan zelf uit waarom (dat staat ook in de app):
- 7 × *combinatie B met liften, lineair 3 dagen* en 7 × *ferrata D, lus 4*: wel tochten gevonden, maar geen of te
  weinig ferrata-dagen (melding van de generator: "geen ferrata-dag" of "te weinig ferrata-dagen");
- 2 × combinatie C lus 5 en 1 × combinatie C met gletsjers: idem, geen ferrata-dag;
- per regio vooral Berner Oberland (4), Julische Alpen (3; lokale Sloveense paden ontbreken deels in OSM),
  Glockner (2) en Glarus (2).

Een tocht zonder voorstel is dus geen fout: de regels (elke dag binnen je uren, hoogtemeters en graden, genoeg
ferrata-dagen voor het type) worden liever gerespecteerd dan opgerekt.

## Opnieuw draaien
```
node tools/valideer/etappes.mjs --md uit.md      # gepubliceerde etappes (1–2 min)
node tools/valideer/relaties.mjs --md uit.md     # bewegwijzerde routes (eerst tools/valideer/relaties.py op de PBF)
node tools/valideer/massatest.mjs --werkers 4    # alle regio's en profielen
node --test tests/validatie.test.mjs             # de blijvende tests (ook in npm test)
```
