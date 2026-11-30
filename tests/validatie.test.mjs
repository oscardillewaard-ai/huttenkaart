// Validatie als test: gepubliceerde etappes nabouwen, de massatest-regels op de echte data, en de fouten die de
// validatie vond (eenrichting, dubbele bogen bij tegelgrenzen, netto hoogtemeters, gezekerde paden) blijvend bewaken.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { alpen, gebied } from './hulp.mjs'
import { boogToegestaan, kostenVoor, richtingToegestaan, STANDAARD_PROFIEL } from '../public/js/graaf.js'
import { genereer } from '../public/js/generator.js'
import { berekenTocht } from '../public/js/tochtmodel.js'
import { opLijnstuk, Raster } from '../public/js/geo.js'
import { omhoogOmlaag } from '../tools/alpen/dem.mjs'
import { ferrataTijd } from '../public/js/reis.js'
import { eenrichting } from '../tools/alpen/tegelgraaf.mjs'
import { valideerEtappes } from '../tools/valideer/etappes.mjs'
import { controleer, SCENARIO } from '../tools/valideer/massatest.mjs'

const WANDEL = { ...STANDAARD_PROFIEL, modus: 'wandel', maxFerrata: null, maxSac: 4 }

test('eenrichting: OSM-tags goed gelezen (oneway:foot gaat voor, op wegen geldt oneway niet voor voetgangers)', () => {
  assert.equal(eenrichting({ highway: 'via_ferrata', oneway: 'yes' }), 1)
  assert.equal(eenrichting({ highway: 'path', oneway: '-1' }), -1)
  assert.equal(eenrichting({ highway: 'residential', oneway: 'yes' }), 0)
  assert.equal(eenrichting({ highway: 'residential', oneway: 'yes', 'oneway:foot': 'yes' }), 1)
  assert.equal(eenrichting({ highway: 'path', oneway: 'yes', 'oneway:foot': 'no' }), 0)
  assert.equal(eenrichting({ highway: 'path', via_ferrata_scale: '2', oneway: 'yes' }), 1)
})

test('eenrichting: de router loopt nooit tegen een eenrichtings-ferrata in (Dachstein)', async () => {
  const G = await gebied(13.64, 47.48, 22)
  const p = { ...STANDAARD_PROFIEL, modus: 'ferrata', maxFerrata: 6, maxSac: 6, onbekendFerrata: 'ja' }
  const k = kostenVoor(G.g, p)
  let n = 0
  for (let e = 0; e < G.g.m; e++) {
    const ow = G.g.E.ow[e]
    if (!ow) continue
    n++
    assert.equal(k[ow === 1 ? e * 2 + 1 : e * 2], Infinity, 'tegenrichting niet verboden')
    assert.ok(richtingToegestaan(G.g, ow === 1 ? e * 2 : e * 2 + 1))
  }
  assert.ok(n > 10, `te weinig eenrichtingsbogen (${n})`)
})

test('tegelgrenzen: geen dubbele, verschillend geknipte bogen', async () => {
  for (const [lon, lat] of [[11.62, 46.45], [13.64, 47.48]]) {
    const G = await gebied(lon, lat, 15, { liften: false }) // liften zijn rechte lijnen boven paden: niet meetellen
    const g = G.g
    const tegelVan = (e) => g.tegels.find(([a, b]) => e >= a && e < b)?.[2] ?? 'lift' // liftbogen horen bij geen tegel
    const r = new Raster(0.002)
    for (let e = 0; e < g.m; e++) { const q = g.punten(e * 2); for (let i = 1; i < q.length; i++) r.voegToe((q[i - 1][0] + q[i][0]) / 2, (q[i - 1][1] + q[i][1]) / 2, [e, i]) }
    let dubbel = 0
    for (let e = 0; e < g.m; e++) {
      if (g.E.l[e] < 20) continue
      const q = g.punten(e * 2)
      const k0 = Math.floor((q.length - 1) / 2)
      const m = [(q[k0][0] + q[k0 + 1][0]) / 2, (q[k0][1] + q[k0 + 1][1]) / 2] // echt midden van een lijnstuk, geen knoop
      for (const [e2, i] of r.dichtbij(m[0], m[1], 0.0005)) {
        if (e2 === e || tegelVan(e2) === tegelVan(e)) continue
        const q2 = g.punten(e2 * 2)
        if (opLijnstuk(m, q2[i - 1], q2[i]).d < 1) { dubbel++; break }
      }
    }
    assert.ok(dubbel <= 3, `${dubbel} dubbele bogen rond ${lon},${lat}`)
  }
})

test('hoogtemeters: ↑ − ↓ is precies het hoogteverschil, ruis onder de drempel telt niet', () => {
  const dem = { hoogte: (lon) => 1000 + lon * 1e4 + (Math.round(lon * 1e5) % 2 ? 3 : -3) } // helling + ruis van ±3 m
  const lijn = Array.from({ length: 50 }, (_, i) => [i * 0.0003, 46])
  const [op, af] = omhoogOmlaag(dem, lijn, (a, b) => Math.hypot((b[0] - a[0]) * 77000, (b[1] - a[1]) * 111000))
  assert.ok(Math.abs(op - af - (dem.hoogte(lijn.at(-1)[0]) - dem.hoogte(0))) <= 1)
  assert.ok(af <= 10, `ruis telt als afdalen: ${af}`)
})

test('gezekerde paden (graad 0 / 0+) zijn wandelbaar en tellen niet als ferrata-dag', async () => {
  const G = await gebied(11.62, 46.45, 24)
  let n = 0
  for (let e = 0; e < G.g.m; e++) {
    const f = G.g.E.f[e]
    if (f === 1) { n++; assert.equal(boogToegestaan(G.g, e, { ...WANDEL, maxSac: 3 }), true); assert.equal(boogToegestaan(G.g, e, { ...WANDEL, maxSac: 2 }), false); assert.equal(boogToegestaan(G.g, e, { ...WANDEL, gezekerd: false }), false) }
    if (f === 2) { assert.equal(boogToegestaan(G.g, e, { ...WANDEL, maxSac: 4 }), true); assert.equal(boogToegestaan(G.g, e, { ...WANDEL, maxSac: 3 }), false) }
    if (f > 2) assert.equal(boogToegestaan(G.g, e, WANDEL), false)
  }
  assert.ok(n > 0)
})

test('referentie-etappes (bookatrekking, Moon Honey, komoot, Salzkammergut): Rosengarten en Dachstein binnen de marge', async () => {
  const d = await alpen()
  const ref = JSON.parse(readFileSync(join(import.meta.dirname, 'referenties/etappes.json'), 'utf8'))
  // In de bootstrap-data zitten alleen Rosengarten en Dachstein; met de volledige data alle tochten
  if (d.index.bootstrap) ref.tochten = ref.tochten.filter((t) => ['rosengarten', 'dachstein'].includes(t.id))
  const uit = (await valideerEtappes({ ref })).filter((r) => !r.informatief)
  const oordelen = uit.flatMap((r) => Object.values(r.oordeel || {}))
  const ok = oordelen.filter((o) => o.ok).length
  assert.ok(uit.filter((r) => !r.fout).length >= uit.length - 1, `niet gerouteerd: ${uit.filter((r) => r.fout).map((r) => `${r.van}→${r.naar}: ${r.fout}`).join('; ')}`)
  assert.ok(ok / oordelen.length >= 0.85, `${ok}/${oordelen.length} binnen de marge`)
  const santner = uit.find((r) => /Paolina/.test(r.hutA || ''))
  if (santner) assert.equal(santner.ferrataOk, true, 'Paolina → Gartlhütte loopt niet over de Santner Klettersteig')
})

test('massatest-regels: alle tochten in Rosengarten en Dachstein zijn foutloos', async () => {
  const d = await alpen()
  const fouten = []
  let aantal = 0
  for (const regio of [{ id: 'rosengarten', lon: 11.62, lat: 46.45, km: 24 }, { id: 'dachstein', lon: 13.64, lat: 47.48, km: 22 }]) {
    for (const sc of SCENARIO) {
      const p = { ...STANDAARD_PROFIEL, ...sc.profiel }
      const o = { maxUurPerDag: 7, maxHmPerDag: 1400, maxHoogte: 3300, ...sc.opts }
      const G = await gebied(regio.lon, regio.lat, regio.km, { liften: !!p.liften })
      const r = genereer(G.g, { huts: G.huts, toegang: G.toegang }, { centrum: [regio.lon, regio.lat], straalKm: regio.km, ...o }, p)
      const G2 = await gebied(regio.lon, regio.lat, regio.km, { liften: true })
      const data = { hutten: d.hutMap, punten: new Map([...G2.toegang, ...G2.eten, ...G2.toppen].map((x) => [x.id, x])) }
      for (const t of r.tochten) {
        aantal++
        const b = berekenTocht(G2.g, data, t.plan, p, { eten: G2.eten, toppen: G2.toppen, ferratas: d.ferratas, periode: o.periode })
        b.gpx = b.etappes.filter((e) => e.codes).map(() => ({ naam: 'x', lijn: [[0, 0, 0]], waypoints: [] }))
        for (const f of controleer(G2.g, data, t.plan, p, o, t, b)) fouten.push(`${regio.id} ${sc.id}: ${f}`)
      }
    }
  }
  assert.ok(aantal >= 30, `maar ${aantal} tochten`)
  assert.deepEqual(fouten, [])
})

test('ferrata-tijd: met opgeteld stijgen/dalen binnen de gepubliceerde tijden (Santner, Ramsauer), op − af = instap→uitstap', async () => {
  const d = await alpen()
  const met = d.ferratas.filter((f) => f.op != null)
  assert.ok(met.length > d.ferratas.length * 0.8, `maar ${met.length} ferrata's met op/af`)
  // op − af = hoogteverschil tussen instap en uitstap (laagste en hoogste uiteinde)
  for (const f of met) { const netto = f.uitstap[2] - f.instap[2]; assert.ok(Math.abs(f.op - f.af - netto) <= 1 && f.op >= netto - 1, `${f.naam}: op ${f.op} af ${f.af} instap→uitstap ${netto}`) }
  // Gepubliceerde tijd voor alleen de ferrata (docs/VALIDATIE.md): Santner 2 u (bergsteigen.com), Ramsauer 2–2,5 u
  // (bergsteigen.com, schladming-dachstein.at). Marge 30 %, zoals bij de etappes.
  for (const [naam, lo, hi] of [[/^Santner Klettersteig/, 2, 2], [/^Ramsauer Klettersteig/, 2, 2.5]]) {
    const f = d.ferratas.find((x) => naam.test(x.naam || ''))
    const u = ferrataTijd(f)
    assert.ok(u >= lo * 0.7 && u <= hi * 1.3, `${f.naam}: ${u.toFixed(2)} u, bron ${lo}–${hi} u`)
  }
})
