// Rekenwerk op de ECHTE Alpen-data (public/data/alpen/): tegels samenvoegen, graad-filter, ferrata-routes tegen
// ruwe OSM-geometrie (fixtures uit Overpass, een andere bron dan de PBF), generator, tochtdetails, eigen graad.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { alpen, gebied, fixture } from './hulp.mjs'
import { dijkstra, kostenVoor, padNaar, STANDAARD_PROFIEL, boogToegestaan } from '../public/js/graaf.js'
import { padStats } from '../public/js/etappe.js'
import { genereer } from '../public/js/generator.js'
import { berekenTocht } from '../public/js/tochtmodel.js'
import { Rekenkern } from '../public/js/rekenkern.js'
import { opLijnstuk } from '../public/js/geo.js'
import { ferrataRang, F_ONBEKEND } from '../public/js/graad.js'
import { zetGraden, ferrataGroepen, ferrataSleutel } from '../public/js/ontdek.js'

const COMBI_C = { ...STANDAARD_PROFIEL, modus: 'combi', maxFerrata: 3, maxSac: 4 }
const WANDEL = { ...STANDAARD_PROFIEL, modus: 'wandel', maxFerrata: null, maxSac: 4 }
const GEBIEDEN = [
  { id: 'rosengarten', lon: 11.62, lat: 46.45, km: 24, dagen: 5, fixture: 'osm-ferrata-rosengarten.json' },
  { id: 'dachstein', lon: 13.64, lat: 47.48, km: 22, dagen: 4, fixture: 'osm-ferrata-dachstein.json' },
]
const kern = () => new Rekenkern(async (p) => JSON.parse(readFileSync(join(import.meta.dirname, '../public/data/alpen', p), 'utf8')))

test('data: hutten met herkomst, ferrata\'s met originele graad, tegels aanwezig', async () => {
  const d = await alpen()
  assert.ok(d.hutten.length > 5000, 'te weinig hutten voor de hele Alpen')
  assert.ok(d.ferratas.length > 1000)
  assert.ok(d.index.tegels.length >= (d.index.bootstrap ? 15 : 300), 'te weinig tegels')
  for (const h of d.hutten) { assert.ok(h.bron, 'hut zonder bron'); assert.ok(h.naam, 'hut zonder naam') }
  const metGraad = d.ferratas.filter((f) => f.rang != null)
  for (const f of metGraad.slice(0, 300)) assert.ok(f.origineel.length >= 1, 'genormaliseerde graad zonder origineel')
  for (const f of metGraad.slice(0, 300)) assert.equal(f.rang, Math.max(...f.origineel.map(ferrataRang).filter((r) => r != null)))
})

test('tegels: knopen over de tegelgrens worden één knoop (route van tegel naar tegel)', async () => {
  const G = await gebied(13.64, 47.48, 22)
  assert.ok(G.g.tegels.length >= 4)
  // Simonyhütte en Hofpürglhütte liggen in verschillende tegels
  const a = G.hut('Simonyh')
  const b = G.hut('Hofp[üu]rgl')
  const r = dijkstra(G.g, kostenVoor(G.g, WANDEL), [{ n: a.n }], { doelen: [b.n] })
  assert.ok(Number.isFinite(r.dist[b.n]), 'geen route over de tegelgrens')
  const s = padStats(G.g, padNaar(G.g, r.prev, b.n), WANDEL)
  assert.ok(s.uren > 2 && s.uren < 16, `onverwachte tijd ${s.uren}`)
  assert.notEqual(a.gt, b.gt, 'hutten liggen in dezelfde tegel')
})

test('graad-filter: een ferrata wordt aan zijn ferrata-graad getoetst, niet aan T; onbekend blijft verboden tot opt-in', async () => {
  const G = await gebied(11.62, 46.45, 24)
  const COMBI_C = { ...STANDAARD_PROFIEL, modus: 'combi', maxFerrata: 3, maxSac: 4, gletsjer: true } // gletsjers mogen hier: we toetsen alleen de graad
  const E = G.g.E
  let gezien = { boven: 0, onbekend: 0, hogeT: 0 }
  for (let e = 0; e < G.g.m; e++) {
    if (!E.f[e]) continue
    if (E.f[e] === F_ONBEKEND) {
      gezien.onbekend++
      assert.equal(boogToegestaan(G.g, e, COMBI_C), false)
      const fa = E.fa[e] ? (E.fa[e] - 1) / 2 : 3 // bij 'ja' telt een afgeleide graad mee, anders C
      assert.equal(boogToegestaan(G.g, e, { ...COMBI_C, onbekendFerrata: 'ja' }), fa <= 3)
      continue
    }
    const r = (E.f[e] - 1) / 2
    assert.equal(boogToegestaan(G.g, e, COMBI_C), r <= 3)
    // graad 0 / 0+ = gezekerd pad: in een wandeltocht toegestaan (vanaf T3 / T4); echte ferrata's niet
    assert.equal(boogToegestaan(G.g, e, WANDEL), r < 1)
    if (r > 3) gezien.boven++
    if (E.s[e] > 4 && r <= 3) { gezien.hogeT++; assert.equal(boogToegestaan(G.g, e, COMBI_C), true, 'T-graad blokkeert een ferrata') }
  }
  assert.ok(gezien.onbekend > 0 && gezien.boven > 0, JSON.stringify(gezien))
})

test('een ferrata-tocht loopt écht over de ferrata: geometrie komt overeen met de ruwe OSM-data (Overpass)', async () => {
  for (const geb of GEBIEDEN) {
    const raw = fixture(geb.fixture).filter((e) => e.geometry?.length > 1)
    const lijnen = raw.map((e) => e.geometry.map((q) => [q.lon, q.lat]))
    // De fixture dekt alleen het oude vakje; stukken daarbuiten slaan we over
    const xs = lijnen.flat().map((q) => q[0]); const ys = lijnen.flat().map((q) => q[1])
    const inFixture = (pt) => pt[0] > Math.min(...xs) && pt[0] < Math.max(...xs) && pt[1] > Math.min(...ys) && pt[1] < Math.max(...ys)
    const afstandTot = (pt) => {
      let min = Infinity
      for (const l of lijnen) for (let i = 0; i < l.length - 1; i++) {
        if (pt[0] < Math.min(l[i][0], l[i + 1][0]) - 0.003 || pt[0] > Math.max(l[i][0], l[i + 1][0]) + 0.003 || pt[1] < Math.min(l[i][1], l[i + 1][1]) - 0.003 || pt[1] > Math.max(l[i][1], l[i + 1][1]) + 0.003) continue
        min = Math.min(min, opLijnstuk(pt, l[i], l[i + 1]).d)
      }
      return min
    }
    const G = await gebied(geb.lon, geb.lat, geb.km)
    const r = genereer(G.g, { huts: G.huts, toegang: G.toegang }, { dagen: geb.dagen, vorm: 'lus' }, COMBI_C)
    assert.ok(r.tochten.length >= 1, `${geb.id}: geen tochten`)
    const data = { hutten: G.d.hutMap, punten: new Map(G.toegang.map((t) => [t.id, t])) }
    let stukken = 0
    let overgeslagen = 0
    for (const t of r.tochten) {
      const tocht = berekenTocht(G.g, data, t.plan, COMBI_C, { details: false })
      assert.equal(tocht.etappes.filter((e) => e.stats?.ferrataM >= 120).length, t.etappes.filter((e) => e.stats.ferrataM >= 120).length, 'ferrata-dagen blijven na herberekenen (via-punt)')
      for (const e of tocht.etappes) for (const s of (e.segmenten || []).filter((x) => x.ferrata != null && x.lijn.every(inFixture))) {
        stukken++
        const binnen = s.lijn.filter((pt) => afstandTot(pt) < 15).length
        // De Overpass-fixture mist ways met access=no + foot=yes (bijv. way 602132981, graad 0): alleen aaneengesloten
        // stukken die minstens deels in de fixture staan moeten er helemaal op liggen.
        if (binnen === 0) { overgeslagen++; continue }
        assert.ok(binnen / s.lijn.length > 0.9, `${geb.id}: ferrata-stuk ligt niet op een OSM-ferrata (${binnen}/${s.lijn.length}) bij ${s.lijn[0].slice(0, 2)}`)
      }
      for (const e of tocht.etappes) for (const f of e.stats?.ferrataLijst || []) {
        if (f.rang == null || !f.naam) continue
        const osm = raw.filter((x) => x.tags?.name === f.naam).map((x) => ferrataRang(x.tags.via_ferrata_scale) ?? -1)
        if (osm.length) assert.ok(f.rang <= Math.max(...osm) + 0.01, `${f.naam}: graad ${f.rang} hoger dan OSM`)
      }
    }
    assert.ok(stukken - overgeslagen > 0 && overgeslagen <= stukken / 3, `${geb.id}: ${stukken} stukken, ${overgeslagen} niet in de fixture`)
  }
})

test('generator: start bij een toegangspunt, dagen binnen uren/hoogtemeters/graad, lus eindigt bij de start', async () => {
  for (const geb of GEBIEDEN) {
    const G = await gebied(geb.lon, geb.lat, geb.km)
    const opts = { dagen: geb.dagen, maxUurPerDag: 7, maxHmPerDag: 1300, vorm: 'lus', periode: { van: '2027-09-02' } }
    const r = genereer(G.g, { huts: G.huts, toegang: G.toegang }, opts, COMBI_C)
    assert.ok(r.tochten.length >= 2, `${geb.id}: te weinig voorstellen`)
    for (const t of r.tochten) {
      assert.ok(['parkeer', 'ov', 'lift'].includes(t.plan.start.soort))
      assert.equal(t.plan.eind.id, t.plan.start.id)
      assert.equal(t.etappes.length, geb.dagen)
      assert.equal(new Set(t.plan.huts).size, geb.dagen - 1, 'elke nacht een andere hut')
      for (const e of t.etappes) {
        assert.ok(e.stats.uren <= 7.01 && e.stats.op <= 1300)
        if (e.stats.maxFerrata != null) assert.ok(e.stats.maxFerrata <= 3)
      }
      assert.ok(t.etappes.some((e) => e.stats.ferrataM >= 120), 'combinatie zonder ferrata-dag')
      assert.ok(t.redenen.length >= 3)
    }
  }
})

test('wandelvariant: geen meter ferrata, ook niet na herberekenen', async () => {
  const G = await gebied(11.62, 46.45, 24)
  const r = genereer(G.g, { huts: G.huts, toegang: G.toegang }, { dagen: 5, vorm: 'lus' }, WANDEL)
  assert.ok(r.tochten.length >= 1)
  const data = { hutten: G.d.hutMap, punten: new Map(G.toegang.map((t) => [t.id, t])) }
  for (const t of r.tochten) {
    const tocht = berekenTocht(G.g, data, t.plan, WANDEL, { details: false })
    for (const e of tocht.etappes) assert.equal(e.stats.ferrataM, 0)
  }
})

test('lineair eindigt bij een ander toegangspunt (≥ 4 km verder)', async () => {
  const G = await gebied(13.64, 47.48, 22)
  const r = genereer(G.g, { huts: G.huts, toegang: G.toegang }, { dagen: 4, vorm: 'lineair' }, COMBI_C)
  assert.ok(r.tochten.length >= 1)
  for (const t of r.tochten) {
    assert.notEqual(t.plan.eind.id, t.plan.start.id)
    assert.ok(Math.hypot((t.plan.eind.lon - t.plan.start.lon) * 76, (t.plan.eind.lat - t.plan.start.lat) * 111) > 3.9)
  }
})

test('tochtdetails via de rekenkern: doorgang + wandelalternatief, lunch, nachten, gpx, sneeuw', async () => {
  const k = kern()
  const r = await k.genereer({ waar: { lon: 11.62, lat: 46.45, km: 24 }, opts: { dagen: 5, vorm: 'lus', periode: { van: '2027-09-02' } }, profiel: COMBI_C })
  const b = await k.bereken({ plan: r.tochten[0].plan, profiel: COMBI_C, periode: { van: '2027-09-02' } })
  assert.equal(b.etappes.length, 5)
  assert.equal(b.nachten.length, 4)
  const doorgang = b.etappes.flatMap((e) => e.doorgang || [])
  assert.ok(doorgang.length >= 1)
  for (const d of doorgang) { assert.ok(d.label); assert.ok(d.m > 0) }
  assert.ok(b.etappes.some((e) => e.lunch?.length), 'nergens lunch')
  assert.ok(b.etappes.every((e) => e.profiel?.length > 5 && e.sneeuw))
  assert.equal(b.gpx.length, 5)
  assert.ok(b.gpx[0].waypoints.some((w) => /Instap|Lunch/.test(w.naam)) || b.gpx.some((d) => d.waypoints.length > 2))
  assert.equal(b.etappes[0].datum, '2027-09-02')
  assert.equal(b.nachten[3].datum, '2027-09-05')
})

test('liften: met liften toegestaan wordt een liftoptie gevonden die tijd scheelt', async () => {
  const k = kern()
  const r = await k.genereer({ waar: { lon: 11.62, lat: 46.45, km: 24 }, opts: { dagen: 4, vorm: 'lus' }, profiel: COMBI_C })
  let opties = 0
  for (const t of r.tochten) {
    const b = await k.bereken({ plan: t.plan, profiel: COMBI_C })
    for (const e of b.etappes) if (e.lift) { opties++; assert.ok(e.lift.scheeltUren > 0.3 || e.lift.scheeltOp >= 200) }
  }
  assert.ok(opties >= 1, 'geen enkele liftoptie in de Rosengarten')
})

test('eigen graad: een ferrata zonder OSM-graad wordt bruikbaar na instellen, en terugzetten werkt', async () => {
  const G = await gebied(11.62, 46.45, 18)
  const d = await alpen()
  const gr = ferrataGroepen(G.g).find((x) => x.rang == null && x.onbekend && x.fid >= 0)
  assert.ok(gr, 'geen ferrata zonder graad in het gebied')
  const e = gr.bogen[0]
  assert.equal(boogToegestaan(G.g, e, COMBI_C), false)
  const sleutel = ferrataSleutel(G.g, gr, d.ferratas)
  assert.match(sleutel, /^w\d+$/)
  zetGraden(G.g, { [sleutel]: 2 }, d.ferratas)
  assert.equal(boogToegestaan(G.g, e, COMBI_C), true)
  zetGraden(G.g, {}, d.ferratas)
  assert.equal(boogToegestaan(G.g, e, COMBI_C), false)
})
