// Massatest: genereert tochten in alle regio's met verschillende profielen en controleert elke tocht op een reeks
// regels (invarianten). Elke overtreding is een fout in de app of de data.
//   node tools/valideer/massatest.mjs [--regio rosengarten] [--werkers 4] [--json uit.json]
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fork } from 'node:child_process'
import { AlpenData, bboxRond } from '../../public/js/data.js'
import { boogToegestaan, LIFT, richtingToegestaan, STANDAARD_PROFIEL } from '../../public/js/graaf.js'
import { padStats } from '../../public/js/etappe.js'
import { genereer } from '../../public/js/generator.js'
import { berekenTocht } from '../../public/js/tochtmodel.js'
import { openInPeriode } from '../../public/js/seizoen.js'
import { maakGpx } from '../../public/js/gpx.js'
import { kostenRaming } from '../../public/js/kosten.js'
import { afstand } from '../../public/js/geo.js'

const ROOT = join(import.meta.dirname, '../..')
const arg = (n, d = null) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d }

export const SCENARIO = [
  { id: 'wandel-t3-lus4', profiel: { modus: 'wandel', maxFerrata: null, maxSac: 3 }, opts: { dagen: 4, vorm: 'lus' } },
  { id: 'wandel-t4-lin5', profiel: { modus: 'wandel', maxFerrata: null, maxSac: 4 }, opts: { dagen: 5, vorm: 'lineair' } },
  { id: 'combi-c-lus5', profiel: { modus: 'combi', maxFerrata: 3, maxSac: 4 }, opts: { dagen: 5, vorm: 'lus', periode: { van: '2027-09-02', tot: '2027-09-06' } } },
  { id: 'ferrata-d-lus4', profiel: { modus: 'ferrata', maxFerrata: 4, maxSac: 5 }, opts: { dagen: 4, vorm: 'lus', maxUurPerDag: 8 } },
  { id: 'combi-b-lift-lin3', profiel: { modus: 'combi', maxFerrata: 2, maxSac: 4, liften: true }, opts: { dagen: 3, vorm: 'lineair', maxHmPerDag: 900 } },
  { id: 'combi-c-gletsjer-lus4', profiel: { modus: 'combi', maxFerrata: 3, maxSac: 5, gletsjer: true }, opts: { dagen: 4, vorm: 'lus', maxHoogte: 3600, onbemand: true } },
]

/** Alle controles voor één uitgerekende tocht. Geeft een lijst foutmeldingen. */
export function controleer(g, data, plan, p, o, gen, t) {
  const f = []
  const fout = (m) => f.push(m)
  const nachten = o.dagen - 1
  if (t.etappes.length !== o.dagen) fout(`aantal etappes ${t.etappes.length} ≠ ${o.dagen}`)
  if (new Set(plan.huts).size !== plan.huts.length || plan.huts.length !== nachten) fout('niet elke nacht een andere hut')
  if (!['parkeer', 'ov', 'lift'].includes(plan.start?.soort)) fout(`start is geen toegangspunt (${plan.start?.soort})`)
  if (o.vorm === 'lus' && plan.eind?.id !== plan.start?.id) fout('lus eindigt niet bij de start')
  if (o.vorm === 'lineair' && (plan.eind?.id === plan.start?.id || afstand([plan.eind.lon, plan.eind.lat], [plan.start.lon, plan.start.lat]) < 3900)) fout('lineair eindigt te dicht bij de start')
  t.etappes.forEach((e, i) => {
    const w = `dag ${i + 1}`
    if (e.fout) { fout(`${w}: ${e.fout}`); return }
    const c = e.codes
    if (!c.length) fout(`${w}: lege route`)
    if (c.length && g.van(c[0]) !== e.van.n) fout(`${w}: begint niet bij het startpunt`)
    if (c.length && g.naar(c.at(-1)) !== e.naar.n) fout(`${w}: eindigt niet bij het doel`)
    for (let k = 1; k < c.length; k++) if (g.naar(c[k - 1]) !== g.van(c[k])) { fout(`${w}: route is niet aaneengesloten bij boog ${k}`); break }
    for (const code of c) {
      const b = code >> 1
      if (!boogToegestaan(g, b, p)) { fout(`${w}: boog buiten profiel (f=${g.E.f[b]} s=${g.E.s[b]} gl=${g.E.gl[b]} k=${g.E.k[b]})`); break }
      if (!richtingToegestaan(g, code)) { fout(`${w}: eenrichting tegen de richting in (${g.naam(b) || 'naamloos'})`); break }
      if (g.E.k[b] === LIFT && !p.liften) { fout(`${w}: lift zonder toestemming`); break }
    }
    const s = e.stats
    for (const k of ['afstand', 'op', 'af', 'uren']) if (!Number.isFinite(s[k]) || s[k] < 0) fout(`${w}: ${k} ongeldig (${s[k]})`)
    if (s.uren > (o.maxUurPerDag ?? 7) + 0.25) fout(`${w}: ${s.uren.toFixed(2)} u > max`)
    if (s.op > (o.maxHmPerDag ?? 1400) + 30) fout(`${w}: ${s.op} hm > max`)
    if (s.hoogste != null && s.hoogste > (o.maxHoogte ?? 3300) + 30) fout(`${w}: hoogste punt ${s.hoogste} > max`)
    if (p.maxFerrata != null && s.maxFerrata != null && s.maxFerrata > p.maxFerrata) fout(`${w}: ferrata ${s.maxFerrata} > limiet`)
    if (p.modus === 'wandel' && s.ferrataM > 0) fout(`${w}: wandeltocht met ${Math.round(s.ferrataM)} m ferrata`)
    if (!p.gletsjer && s.gletsjerM > 25) fout(`${w}: gletsjer zonder toestemming`)
    // Hoogtemeters netto = hoogteverschil tussen begin en eind (per boog afgerond: ±0,5 m per boog)
    const netto = s.op - s.af + (s.liften || []).reduce((t, l) => t + l.op - l.af, 0) // met de lift overbrugd telt niet als gelopen
    const verschil = g.ne[e.naar.n] - g.ne[e.van.n]
    if (c.length && Math.abs(netto - verschil) > 0.5 * c.length + 15) fout(`${w}: ↑−↓ = ${netto} maar hoogteverschil ${verschil}`)
    // Generator-cijfers ≈ herberekende cijfers (zelfde plan, met via-punt)
    const gs = gen.etappes[i]?.stats
    if (gs && Math.abs(gs.uren - s.uren) > Math.max(0.3, gs.uren * 0.1)) fout(`${w}: herberekend ${s.uren.toFixed(2)} u ≠ voorstel ${gs.uren.toFixed(2)} u`)
    if (gs && (gs.ferrataM >= 120) !== (s.ferrataM >= 120)) fout(`${w}: ferrata-dag verdwijnt/ontstaat bij herberekenen`)
    // Details
    for (const d of e.doorgang || []) if (p.maxFerrata != null && d.rang != null && d.rang > p.maxFerrata) fout(`${w}: doorgang ${d.naam} boven limiet`)
    for (const l of e.lunch || []) { if (l.omweg > 10) fout(`${w}: lunch ${l.naam} ${l.omweg} min omweg`); if (l.id && (l.id === plan.huts[i] || l.id === plan.huts[i - 1])) fout(`${w}: lunch bij de eigen hut`) }
    if (e.lift && !(e.lift.liften?.length && (e.lift.scheeltUren > 0.3 || e.lift.scheeltOp >= 200))) fout(`${w}: liftoptie zonder winst`)
    if (e.alt?.codes) {
      const s2 = padStats(g, e.alt.codes, p)
      if (e.alt.soort === 'ferrata' && e.alt.codes.some((cc) => g.E.f[cc >> 1] > 1) && s2.ferrataM >= s.ferrataM) fout(`${w}: wandelalternatief heeft niet minder ferrata`)
      for (let k = 1; k < e.alt.codes.length; k++) if (g.naar(e.alt.codes[k - 1]) !== g.van(e.alt.codes[k])) { fout(`${w}: wandelalternatief niet aaneengesloten`); break }
      for (const code of e.alt.codes) if (!richtingToegestaan(g, code)) { fout(`${w}: wandelalternatief tegen eenrichting in`); break }
    }
    for (const tp of e.toppen || []) if (!(tp.rondUren > 0 && tp.rondUren < 4)) fout(`${w}: top ${tp.naam} ${tp.rondUren} u`)
    if (e.sneeuw && !['laag', 'middel', 'hoog'].includes(e.sneeuw.niveau)) fout(`${w}: sneeuwniveau ongeldig`)
  })
  t.nachten.forEach((n, i) => {
    const h = data.hutten.get(plan.huts[i])
    if (!h) { fout(`nacht ${i + 1}: hut onbekend`); return }
    if (!o.onbemand && !h.bemand) fout(`nacht ${i + 1}: onbemande hut ${h.naam}`)
    if (o.periode?.van && openInPeriode(h.seizoen, o.periode.van, o.periode.tot || o.periode.van) === false) fout(`nacht ${i + 1}: ${h.naam} dicht in de periode`)
    if (h.hoogte != null && h.hoogte > (o.maxHoogte ?? 3300)) fout(`nacht ${i + 1}: hut boven max. hoogte`)
    for (const x of n.extra || []) if (p.maxFerrata != null && x.rang != null && x.rang > p.maxFerrata) fout(`nacht ${i + 1}: extra ${x.naam} boven limiet`)
  })
  // GPX en kosten
  const xml = maakGpx({ naam: 'test & <tocht>', dagen: t.gpx || [] })
  if (!/^<\?xml/.test(xml) || (xml.match(/<trkseg>/g) || []).length !== (t.gpx || []).length || /&(?!amp;|lt;|gt;|quot;|apos;)/.test(xml)) fout('GPX ongeldig')
  const k = kostenRaming({ hutten: plan.huts.map((id) => data.hutten.get(id)).filter(Boolean), start: { ...plan.start, land: 'AT' }, dagen: o.dagen })
  if (!Number.isFinite(k.totaal) || k.totaal !== k.regels.reduce((s2, r) => s2 + r.bedrag, 0)) fout('kosten tellen niet op')
  return f
}

async function draaiRegio(regio, d) {
  const uit = []
  for (const sc of SCENARIO) {
    const p = { ...STANDAARD_PROFIEL, ...sc.profiel }
    const o = { maxUurPerDag: 7, maxHmPerDag: 1400, maxHoogte: 3300, ...sc.opts }
    const bbox = bboxRond(regio.lon, regio.lat, regio.km)
    const { g } = await d.graafVoor(bbox, { liften: !!p.liften })
    const pt = await d.puntenIn(bbox)
    const metN = (x) => ({ ...x, n: x.g ? g.knoopBij(x.g) : -1 })
    const huts = d.hutten_in(bbox).map(metN)
    const t0 = Date.now()
    let r
    try { r = genereer(g, { huts, toegang: pt.toegang.map(metN) }, { centrum: [regio.lon, regio.lat], straalKm: regio.km, ...o, ferrataNaam: (fid) => d.ferratas[fid]?.naam }, p) } catch (e) { uit.push({ regio: regio.id, scenario: sc.id, fouten: [`generator gooit: ${e.stack}`] }); continue }
    const data = { hutten: d.hutMap, punten: new Map([...pt.toegang, ...pt.eten, ...pt.toppen].map((x) => [x.id, x])) }
    const rij = { regio: regio.id, scenario: sc.id, tochten: r.tochten.length, ms: Date.now() - t0, opmerking: r.opmerking || null, fouten: [] }
    for (const [i, tocht] of r.tochten.entries()) {
      try {
        // Herberekenen met de liften-graaf (zoals de app doet)
        const { g: g2 } = await d.graafVoor(bbox, { liften: true })
        const t = berekenTocht(g2, data, tocht.plan, p, { eten: pt.eten, toppen: pt.toppen, ferratas: d.ferratas, periode: o.periode })
        t.gpx = t.etappes.filter((e) => e.codes).map((e) => ({ naam: 'x', lijn: e.lijn || [[0, 0, 0], [0, 0, 0]], waypoints: [] }))
        for (const m of controleer(g2, data, tocht.plan, p, o, tocht, t)) rij.fouten.push(`tocht ${i + 1}: ${m}`)
      } catch (e) { rij.fouten.push(`tocht ${i + 1}: gooit ${e.stack.split('\n').slice(0, 3).join(' | ')}`) }
    }
    uit.push(rij)
    console.log(`${regio.id.padEnd(16)} ${sc.id.padEnd(22)} ${String(r.tochten.length).padStart(2)} tochten ${String(rij.ms).padStart(6)} ms  ${rij.fouten.length ? `❌ ${rij.fouten.length}` : '✅'}${r.tochten.length ? '' : `  (${r.opmerking})`}`)
  }
  return uit
}

if (process.argv.includes('--werker')) {
  const regios = JSON.parse(process.argv[process.argv.indexOf('--werker') + 1])
  const d = await new AlpenData(async (p) => JSON.parse(await readFile(join(ROOT, 'public/data/alpen', p), 'utf8'))).start()
  const uit = []
  for (const r of regios) uit.push(...(await draaiRegio(r, d)))
  process.send(uit)
} else if (process.argv[1] === import.meta.filename) {
  let regios = JSON.parse(await readFile(join(ROOT, 'data/regios.json'), 'utf8'))
  if (arg('--regio')) regios = regios.filter((r) => arg('--regio').split(',').includes(r.id))
  const n = Math.min(Number(arg('--werkers', 4)), regios.length)
  const delen = Array.from({ length: n }, (_, i) => regios.filter((_, j) => j % n === i))
  const resultaten = (await Promise.all(delen.map((deel) => new Promise((ok) => {
    const p = fork(import.meta.filename, ['--werker', JSON.stringify(deel)], { execArgv: ['--max-old-space-size=3500'] })
    let res = []
    p.on('message', (m) => { res = m })
    p.on('exit', () => ok(res))
  })))).flat()
  const fouten = resultaten.flatMap((r) => r.fouten.map((f) => `${r.regio} ${r.scenario} ${f}`))
  const tochten = resultaten.reduce((s, r) => s + (r.tochten || 0), 0)
  console.log(`\n${resultaten.length} runs, ${tochten} tochten, ${fouten.length} fouten; ${resultaten.filter((r) => !r.tochten).length} runs zonder voorstel`)
  const soorten = {}
  for (const f of fouten) { const k = f.replace(/^\S+ \S+ tocht \d+: /, '').replace(/dag \d+/, 'dag N').replace(/nacht \d+/, 'nacht N').replace(/[\d.,]+/g, '#').slice(0, 70); soorten[k] = (soorten[k] || 0) + 1 }
  console.log(Object.entries(soorten).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => `${String(v).padStart(4)}× ${k}`).join('\n'))
  if (arg('--json')) await writeFile(arg('--json'), JSON.stringify({ resultaten, fouten }, null, 1))
}
