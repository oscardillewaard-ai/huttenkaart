// Validatie als test: gepubliceerde etappes nabouwen, de massatest-regels op de echte data, en de fouten die de
// validatie vond (eenrichting, dubbele bogen bij tegelgrenzen, netto hoogtemeters, gezekerde paden) blijvend bewaken.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { alpen, gebied } from './hulp.mjs'
import { boogToegestaan, kostenVoor, richtingToegestaan, STANDAARD_PROFIEL } from '../public/js/graaf.js'
import { genereer } from '../public/js/generator.js'
import { routeVia } from '../public/js/etappe.js'
import { schoonProfiel } from '../public/js/validate.js'
import { inRing, regioCijfers, regioToppen, regioVlakken } from '../public/js/regios.js'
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

test('ferrata-keuze, asfalt mijden en toppen als omweg (Rosengarten)', async () => {
  const d = await alpen()
  const G = await gebied(11.62, 46.45, 24, { liften: false })
  const opts = { centrum: [11.62, 46.45], straalKm: 24, dagen: 4, vorm: 'lus', maxUurPerDag: 7, maxHmPerDag: 1400, maxHoogte: 3300 }
  const maak = (extra) => { const p = schoonProfiel({ ...STANDAARD_PROFIEL, modus: 'combi', maxFerrata: 3, maxSac: 4, ...extra }); return { p, r: genereer(G.g, { huts: G.huts, toegang: G.toegang }, opts, p) } }
  const fDagen = (t) => t.etappes.filter((e) => e.stats.ferrataM >= 120).length
  const twee = maak({ ferrataKeuze: '2' })
  assert.ok(twee.r.tochten.length > 0, twee.r.opmerking)
  for (const t of twee.r.tochten) assert.ok(fDagen(t) >= 2, `${fDagen(t)} ferrata-dagen bij "minstens 2"`)
  const nodig = maak({ ferrataKeuze: 'nodig' })
  assert.ok(nodig.r.tochten.length > 0, nodig.r.opmerking)
  assert.equal(nodig.p.ferrataVoorkeur, 3)
  const gem = (r, f) => r.tochten.reduce((s, t) => s + f(t), 0) / r.tochten.length
  assert.ok(gem(nodig.r, (t) => t.etappes.reduce((s, e) => s + e.stats.ferrataM, 0)) < gem(twee.r, (t) => t.etappes.reduce((s, e) => s + e.stats.ferrataM, 0)), 'alleen-als-nodig heeft niet minder ferrata')
  // Asfalt mijden: tussen dezelfde twee hutten nooit meer meters over wegen
  const weg = (p, a, b) => { const r = routeVia(G.g, p, a, b, []); return r ? r.codes.reduce((s, c) => s + (G.g.E.k[c >> 1] >= 3 && G.g.E.k[c >> 1] <= 5 ? G.g.E.l[c >> 1] : 0), 0) : null }
  const H = G.huts.filter((h) => h.n >= 0)
  let getest = 0
  for (let i = 0; i + 1 < H.length && getest < 15; i += 3) {
    const a = weg(nodig.p, H[i].n, H[i + 1].n)
    const b = weg({ ...nodig.p, asfaltMijden: true }, H[i].n, H[i + 1].n)
    if (a == null || b == null) continue
    getest++
    assert.ok(b <= a + 1, `asfalt mijden geeft meer weg (${b} > ${a} m)`)
  }
  assert.ok(getest >= 5)
  // Top als via-punt: de etappe komt dan echt op de top
  const t = twee.r.tochten[0]
  const G2 = await gebied(11.62, 46.45, 24, { liften: true })
  const data = { hutten: d.hutMap, punten: new Map([...G2.toegang, ...G2.eten, ...G2.toppen].map((x) => [x.id, x])) }
  const b = berekenTocht(G2.g, data, t.plan, twee.p, { eten: G2.eten, toppen: G2.toppen, ferratas: d.ferratas })
  const dag = b.etappes.findIndex((e) => e.toppen?.length)
  assert.ok(dag >= 0, 'geen top onderweg gevonden')
  const top = b.etappes[dag].toppen[0]
  const plan2 = { ...t.plan, vias: { ...(t.plan.vias || {}), [dag]: [...(t.plan.vias?.[dag] || []), top.via] } }
  const b2 = berekenTocht(G2.g, data, plan2, twee.p, { eten: G2.eten, toppen: G2.toppen, ferratas: d.ferratas, details: false })
  assert.ok(!b2.etappes[dag].fout && b2.etappes[dag].stats.uren > b.etappes[dag].stats.uren, 'omweg via top niet langer')
  // De omweg kost hooguit de geschatte heen-en-terugtijd (de router mag over de top doorlopen) en komt op de top
  const omweg = b2.etappes[dag].stats.uren - b.etappes[dag].stats.uren
  assert.ok(omweg > 0.05 && omweg <= top.rondUren + 0.25, `omweg ${omweg.toFixed(2)} u, geschat ${top.rondUren.toFixed(2)} u`)
  assert.ok(b2.etappes[dag].stats.hoogste >= (top.hoogte ?? 0) - 100, `komt niet op de top: ${b2.etappes[dag].stats.hoogste} < ${top.hoogte} (${top.naam})`)
})

test('gebiedscijfers: hutten, ferrata\'s per graad en toppen binnen de regiocirkel', async () => {
  const d = await alpen()
  const regios = JSON.parse(readFileSync(join(import.meta.dirname, '../public/data/regios.json'), 'utf8'))
  const ros = regios.find((r) => r.id === 'rosengarten')
  const c = regioCijfers(ros, { hutten: d.hutten, ferratas: d.ferratas })
  assert.ok(c.hutten >= 20 && c.ferratas >= 5, JSON.stringify(c))
  assert.equal(c.graad.ab + c.graad.c + c.graad.d + c.graad.onbekend, c.ferratas)
  assert.ok(c.ferrataDichtheid > 0)
  const G = await gebied(ros.lon, ros.lat, ros.km)
  const t = regioToppen(ros, G.toppen)
  assert.ok(t.toppen >= 20 && t.boven3000 <= t.toppen, JSON.stringify(t))
  // Rosengarten (Dolomieten) heeft een hogere ferrata-dichtheid dan het Stubai (gletsjers, wandelgebied)
  const stubai = regioCijfers(regios.find((r) => r.id === 'stubai'), { hutten: d.hutten, ferratas: d.ferratas })
  if (!d.index.bootstrap) assert.ok(c.ferrataDichtheid > stubai.ferrataDichtheid, `${c.ferrataDichtheid} ≤ ${stubai.ferrataDichtheid}`)
})

test('gebieden als puzzelstukken: elk midden in zijn eigen vlak, buren nooit dezelfde kleur', async () => {
  const d = await alpen()
  const regios = JSON.parse(readFileSync(join(import.meta.dirname, '../public/data/regios.json'), 'utf8'))
  const v = regioVlakken(regios, d.index.grens)
  assert.equal(v.length, regios.length)
  for (const r of regios) for (const w of v) assert.equal(inRing([r.lon, r.lat], w.ring), w.id === r.id, `${r.id} in vlak ${w.id}`)
  for (const w of v) for (const b of w.buren) assert.notEqual(v.find((x) => x.id === b).kleur, w.kleur, `${w.id} en ${b}`)
  assert.ok(v.every((w) => w.buren.length >= 1))
})
