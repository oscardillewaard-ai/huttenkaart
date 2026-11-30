# Compleetheidsrapport Alpen-data

Gebouwd 2026-11-30. Gemaakt door `tools/alpen/rapport.mjs`; de build stopt bij meer dan 2 % terugval.

## Per club
Telling = hutten in onze data met die club als eigenaar/beheerder (uit OSM `operator`/`owner`, anders Wikidata), binnen de Alpengrens. Referentie = officieel aantal (zie `data/referentie-clubs.json`). Drempel 95 % voor SAC, DAV, ÖAV en AVS.

| Club | Gevonden | Referentie | % | Drempel | Wikidata kent | daarvan in OSM | aangevuld uit Wikidata |
|---|---:|---:|---:|---|---:|---:|---:|
| SAC | 240 | 153 | 156.9 | ✅ | 214 | 202 | 6 |
| DAV | 298 | 250 | 119.2 | ✅ | 240 | 230 | 8 |
| ÖAV | 222 | 232 | 95.7 | ✅ | 153 | 145 | 7 |
| AVS | 13 | 11 | 118.2 | ✅ | 8 | 8 | 0 |
| CAI | 561 | 638 | 87.9 | – | 216 | 209 | 6 |
| FFCAM | 79 | 120 | 65.8 | – | 57 | 55 | 1 |
| PZS | 98 | 177 | 55.4 | – | 66 | 45 | 21 |

Let op: de telling meet of een hut aan een club is toegewezen, niet of élke officiële hut erin zit (daarvoor bestaat geen open lijst). Boven 100 % betekent dat secties ook hutten beheren die niet in de officiële telling zitten, of dat een hut verkeerd is ingedeeld (bijv. DAV/ÖAV bij een "Sektion" zonder club; land beslist dan).

## Per land
| Land | Hutten | Bemand | Met club | Met slaapplaatsen | Met seizoen | Met contact | Aan routegraaf | Uit Wikidata |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| AT | 1715 | 1542 | 524 | 175 | 123 | 1006 | 1709 | 12 |
| CH | 934 | 771 | 262 | 369 | 73 | 611 | 916 | 6 |
| DE | 196 | 121 | 110 | 43 | 49 | 151 | 63 | 3 |
| FR | 923 | 374 | 78 | 334 | 35 | 310 | 897 | 1 |
| IT | 2376 | 1295 | 578 | 879 | 256 | 1113 | 2351 | 6 |
| LI | 1 | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| SI | 201 | 155 | 103 | 59 | 21 | 120 | 46 | 22 |

## Via ferrata's
1467 ferrata's, 1293 met graad (88.1 %), 52 deels zonder graad, 1435 in de routegraaf.

## Regressies
Geen (of geen vorig rapport om mee te vergelijken).
