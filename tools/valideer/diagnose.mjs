// Diagnose-hulp: route tussen twee hutten onder verschillende profielen, met wat er langs de route ligt.
//   node tools/valideer/diagnose.mjs "<hut A regex>" "<hut B regex>"
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AlpenData, bboxRond } from '../../public/js/data.js'
import { STANDAARD_PROFIEL } from '../../public/js/graaf.js'
import { padStats, routeVia } from '../../public/js/etappe.js'
import { afstand } from '../../public/js/geo.js'

const [reA, reB] = process.argv.slice(2)
const basis = join(import.meta.dirname, '../../public/data/alpen')
const d = await new AlpenData(async (p) => JSON.parse(await readFile(join(basis, p), 'utf8'))).start()
const z = (re) => d.hutten.filter((h) => h.g && new RegExp(re, 'i').test(h.naam))
let paar = null
for (const a of z(reA)) for (const b of z(reB)) { const x = afstand([a.lon, a.lat], [b.lon, b.lat]); if (a !== b && x < 25000 && (!paar || x < paar.x)) paar = { a, b, x } }
console.log(paar.a.naam, '→', paar.b.naam, Math.round(paar.x), 'm hemelsbreed')
const { g } = await d.graafVoor(bboxRond((paar.a.lon + paar.b.lon) / 2, (paar.a.lat + paar.b.lat) / 2, paar.x / 2000 + 12), { liften: false })
const W = { ...STANDAARD_PROFIEL, modus: 'wandel', maxFerrata: null, ferrataVoorkeur: 1 }
for (const [naam, p] of [['T4', { ...W, maxSac: 4 }], ['T4+gletsjer', { ...W, maxSac: 4, gletsjer: true }], ['T6', { ...W, maxSac: 6 }], ['T6+gletsjer', { ...W, maxSac: 6, gletsjer: true }], ['combi C T6 glet', { ...W, modus: 'combi', maxFerrata: 3, maxSac: 6, gletsjer: true }]]) {
  const r = routeVia(g, p, g.knoopBij(paar.a.g), g.knoopBij(paar.b.g), [])
  if (!r) { console.log(naam.padEnd(16), 'geen route'); continue }
  const s = padStats(g, r.codes, p)
  const perSac = {}
  let glM = 0
  const glNamen = new Set()
  for (const c of r.codes) { const e = c >> 1; perSac[g.E.s[e]] = (perSac[g.E.s[e]] || 0) + g.E.l[e]; if (g.E.gl[e] > 0) { glM += g.E.gl[e]; glNamen.add(`${g.naam(e) || '?'}(T${g.E.s[e]},k${g.E.k[e]})`) } }
  console.log(naam.padEnd(16), `${(s.afstand / 1000).toFixed(1)} km ↑${s.op} ↓${s.af} ${s.uren.toFixed(1)} u top ${s.hoogste} maxT${s.maxSac} F${s.maxFerrata ?? '-'} gletsjer ${glM} m`, JSON.stringify(Object.fromEntries(Object.entries(perSac).map(([k, v]) => [`T${k}`, Math.round(v)]))), [...glNamen].slice(0, 4).join(' '))
}
