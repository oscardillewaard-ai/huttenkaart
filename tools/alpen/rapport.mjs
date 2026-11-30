// Stap 7 van de Alpen-pipeline: compleetheidsrapport per land en per club.
//   node tools/alpen/rapport.mjs [--vorige pad/naar/vorig-rapport.json]
// - Per club: aantal hutten in onze data (binnen de Alpengrens) tegen het officiële aantal (data/referentie-clubs.json).
// - Dekking t.o.v. Wikidata: welk deel van de clubhutten die Wikidata kent zit in OSM, en hoeveel vulden we aan uit Wikidata.
// - Per land: hutten, bemand, met club, met slaapplaatsen, met seizoen, met contact, aan de routegraaf.
// - Regressie: valt een clubtelling meer dan maxRegressie terug t.o.v. het vorige rapport, dan stopt de build (exit 1).
// Uitvoer: public/data/alpen/rapport.json en docs/COMPLEETHEID.md.
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { inVeelhoek, ROOT, TMP, UIT } from './gemeen.mjs'

const ref = JSON.parse(await readFile(join(ROOT, 'data/referentie-clubs.json'), 'utf8'))
const hutten = JSON.parse(await readFile(join(UIT, 'hutten.json'), 'utf8')).hutten.filter((h) => inVeelhoek(h.lon, h.lat))
const ferratas = JSON.parse(await readFile(join(UIT, 'ferratas.json'), 'utf8')).ferratas
const wdRef = existsSync(join(TMP, 'wd-referentie.json')) ? JSON.parse(await readFile(join(TMP, 'wd-referentie.json'), 'utf8')).filter((r) => r.inAlpen) : []
const index = JSON.parse(await readFile(join(UIT, 'index.json'), 'utf8'))
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null)

const clubs = {}
for (const [club, r] of Object.entries(ref.clubs)) {
  const n = hutten.filter((h) => h.club === club).length
  const noemer = r.alpen ?? r.totaal
  const wd = wdRef.filter((x) => x.club === club)
  const inOsm = wd.filter((x) => x.hut && !x.hut.startsWith('wd')).length
  const aangevuld = wd.filter((x) => x.hut?.startsWith('wd')).length
  clubs[club] = {
    gevonden: n, referentie: noemer, procent: pct(n, noemer), verplicht: r.verplicht,
    gehaald: r.verplicht ? n / noemer >= ref.drempel : null,
    bemand: hutten.filter((h) => h.club === club && h.bemand).length,
    wikidata: { bekend: wd.length, inOsm, aangevuldUitWikidata: aangevuld, dekkingOsm: pct(inOsm, wd.length) },
    noot: r.noot,
  }
}

const landen = {}
for (const h of hutten) {
  const l = (landen[h.land || '?'] ??= { hutten: 0, bemand: 0, metClub: 0, metCapaciteit: 0, metSeizoen: 0, metContact: 0, aanGraaf: 0, uitWikidata: 0 })
  l.hutten++
  if (h.bemand) l.bemand++
  if (h.club && !['anders', 'prive', 'gemeente'].includes(h.club)) l.metClub++
  if (h.capaciteit) l.metCapaciteit++
  if (h.seizoen) l.metSeizoen++
  if (h.contact?.web || h.contact?.tel || h.contact?.mail) l.metContact++
  if (h.g) l.aanGraaf++
  if (h.id.startsWith('wd')) l.uitWikidata++
}

const rapport = {
  v: 2,
  gebouwd: index.gebouwd,
  osmDatum: index.osmDatum,
  drempel: ref.drempel,
  clubs,
  landen,
  ferratas: { totaal: ferratas.length, metGraad: ferratas.filter((f) => f.rang != null).length, deelsZonderGraad: ferratas.filter((f) => f.rang != null && f.onbekendM > 0).length, inGraaf: ferratas.filter((f) => f.inGraaf).length },
  tegels: index.tegels.length,
  verplichtGehaald: Object.values(clubs).filter((c) => c.verplicht).every((c) => c.gehaald),
}

// Regressie t.o.v. vorige build
const vorigPad = process.argv.includes('--vorige') ? process.argv[process.argv.indexOf('--vorige') + 1] : null
const regressies = []
if (vorigPad && existsSync(vorigPad)) {
  const vorig = JSON.parse(await readFile(vorigPad, 'utf8'))
  for (const [club, c] of Object.entries(clubs)) {
    const v = vorig.clubs?.[club]?.gevonden
    if (v && (v - c.gevonden) / v > ref.maxRegressie) regressies.push(`${club}: ${v} → ${c.gevonden}`)
  }
  const vh = Object.values(vorig.landen || {}).reduce((s, l) => s + l.hutten, 0)
  const nh = Object.values(landen).reduce((s, l) => s + l.hutten, 0)
  if (vh && (vh - nh) / vh > ref.maxRegressie) regressies.push(`alle hutten: ${vh} → ${nh}`)
}
rapport.regressies = regressies
await writeFile(join(UIT, 'rapport.json'), JSON.stringify(rapport, null, 1))

const md = [
  '# Compleetheidsrapport Alpen-data',
  '',
  `Gebouwd ${rapport.gebouwd}${rapport.osmDatum ? `, OSM-stand ${rapport.osmDatum}` : ''}. Gemaakt door \`tools/alpen/rapport.mjs\`; de build stopt bij meer dan ${ref.maxRegressie * 100} % terugval.`,
  '',
  '## Per club',
  `Telling = hutten in onze data met die club als eigenaar/beheerder (uit OSM \`operator\`/\`owner\`, anders Wikidata), binnen de Alpengrens. Referentie = officieel aantal (zie \`data/referentie-clubs.json\`). Drempel ${ref.drempel * 100} % voor SAC, DAV, ÖAV en AVS.`,
  '',
  '| Club | Gevonden | Referentie | % | Drempel | Wikidata kent | daarvan in OSM | aangevuld uit Wikidata |',
  '|---|---:|---:|---:|---|---:|---:|---:|',
  ...Object.entries(clubs).map(([k, c]) => `| ${k} | ${c.gevonden} | ${c.referentie ?? '–'} | ${c.procent ?? '–'} | ${c.verplicht ? (c.gehaald ? '✅' : '❌') : '–'} | ${c.wikidata.bekend} | ${c.wikidata.inOsm} | ${c.wikidata.aangevuldUitWikidata} |`),
  '',
  'Let op: de telling meet of een hut aan een club is toegewezen, niet of élke officiële hut erin zit (daarvoor bestaat geen open lijst). Boven 100 % betekent dat secties ook hutten beheren die niet in de officiële telling zitten, of dat een hut verkeerd is ingedeeld (bijv. DAV/ÖAV bij een "Sektion" zonder club; land beslist dan).',
  '',
  '## Per land',
  '| Land | Hutten | Bemand | Met club | Met slaapplaatsen | Met seizoen | Met contact | Aan routegraaf | Uit Wikidata |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...Object.entries(landen).sort().map(([k, l]) => `| ${k} | ${l.hutten} | ${l.bemand} | ${l.metClub} | ${l.metCapaciteit} | ${l.metSeizoen} | ${l.metContact} | ${l.aanGraaf} | ${l.uitWikidata} |`),
  '',
  `## Via ferrata's\n${rapport.ferratas.totaal} ferrata's, ${rapport.ferratas.metGraad} met graad (${pct(rapport.ferratas.metGraad, rapport.ferratas.totaal)} %), ${rapport.ferratas.deelsZonderGraad} deels zonder graad, ${rapport.ferratas.inGraaf} in de routegraaf.`,
  '',
  regressies.length ? `## ❌ Regressies\n${regressies.map((r) => `- ${r}`).join('\n')}` : '## Regressies\nGeen (of geen vorig rapport om mee te vergelijken).',
  '',
].join('\n')
await writeFile(join(ROOT, 'docs/COMPLEETHEID.md'), md)
console.log(md)
if (regressies.length) { console.error('Regressie:', regressies.join('; ')); process.exit(1) }
