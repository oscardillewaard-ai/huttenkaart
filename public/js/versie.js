// Release-ritueel (zoals Tarapp): bij elke release APP_VERSION ophogen, `CACHE` in sw.js
// naar `huttenkaart-v<APP_VERSION>` zetten en bovenaan CHANGELOG een regel toevoegen.
// tests/versie.test.mjs bewaakt dat ze gelijk zijn.
export const APP_VERSION = 6

export const CHANGELOG = [
  { v: 6, tekst: 'Kies je gebied op de kaart: de Alpen als puzzelkaart met gekleurde, aanklikbare gebieden. Filter op land, en kleur de gebieden op ferrata-dichtheid, hutten of toppen; per gebied zie je hoeveel hutten, via ferrata\'s (per graad) en toppen er zijn. 🧩' },
  { v: 5, tekst: 'Zelf kiezen hoe de tocht eruitziet: via ferrata\'s alleen als het niet anders kan, onderweg zonder omweg, of minstens 1–3 ferrata-dagen; toppen als omweg (1–3 of waar het in de dag past) en asfalt zo veel mogelijk vermijden. Bij elke etappe en hut kun je een top meenemen of weer weglaten. ▲' },
  { v: 4, tekst: 'Plannen gaat sneller: de voorstellen staan naast elkaar op de kaart, elk in een eigen kleur. Klik of blader met ← → om ze te bekijken, of zet ze in een tabel naast elkaar. Bij een tocht blader je met ← → of 1–9 door de dagen, ga je van een etappe naar de hut van die nacht, en vervang je een nacht door een hut die je op de kaart aanklikt (met ongedaan maken). Ook betere routes en tijden: eenrichtings-ferrata\'s, gezekerde paden (graad 0), nauwkeuriger hoogtemeters en ferrata-tijden die de tussenklimmen meetellen. 🗺️' },
  { v: 3, tekst: 'Grote vernieuwing: de hele Alpen, een pc-indeling (dagplanning links, kaart midden, details rechts) en een tochtgenerator zoals Mountain Beat: beste startpunten, ferrata\'s als doorgang of extra, lunchstops, liften, toppen, sneeuw- en gletsjeradvies, terugweg met ov, boekingslijst, kosten, GPX en een PDF-reisgids. 🏔️' },
  { v: 2, tekst: 'Tik een via ferrata op de kaart aan en stel zelf in welke graad hij heeft. Handig als OpenStreetMap geen graad kent; de graad telt mee in netwerk, routes en tochtvoorstellen. 🧗' },
  { v: 1, tekst: 'Eerste versie: kaart met via ferrata\'s en bergpaden, huttennetwerk, tochtgenerator, etappes met hoogteprofiel en GPX, voor Rosengarten en Dachstein. 🏔️' },
]
