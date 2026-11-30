// Router, netwerk en generator op de ECHTE gebiedspakketten (Rosengarten en Dachstein).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pakket, fixture } from './hulp.mjs'
import { STANDAARD_PROFIEL, kostenVoor, dijkstra, padNaar } from '../public/js/graaf.js'
import { berekenTocht } from '../public/js/tochtmodel.js'
import { padStats, routeVia, wandelAlternatief } from '../public/js/etappe.js'
import { huttenNetwerk, plannbareHutten, dagtochten, ferrataGroepen, zetGraden, ferrataSleutel, osmGraad } from '../public/js/ontdek.js'
import { genereer } from '../public/js/generator.js'
import { opLijnstuk } from '../public/js/geo.js'
import { ferrataRang } from '../public/js/graad.js'
import { Rekenkern } from '../public/js/rekenkern.js'

const COMBI_C = { ...STANDAARD_PROFIEL, modus: 'combi', maxFerrata: 3 }
const WANDEL = { ...STANDAARD_PROFIEL, modus: 'wandel', maxFerrata: null }
const GEBIEDEN = [
  { id: 'rosengarten', start: 'Vajolet', dagen: 4, osmFixture: 'osm-ferrata-rosengarten.json' },
  { id: 'dachstein', start: 'Gablonzer', dagen: 4, osmFixture: 'osm-ferrata-dachstein.json' },
]

const dalPunten = (p) => p.poi.filter((x) => ['lift', 'ov', 'parkeer', 'dorp'].includes(x.soort) && x.n != null)

test('de pakketten zijn compleet: hutten met bron, ferrata met graad, hoogtes plausibel', () => {
  for (const { id } of GEBIEDEN) {
    const p = pakket(id)
    assert.ok(p.huts.length > 60, `${id}: ${p.huts.length} hutten`)
    assert.ok(p.huts.filter((h) => h.n != null).length / p.huts.length > 0.95, 'bijna alle hutten aan een pad gekoppeld')
    assert.ok(p.huts.every((h) => h.bron && h.hoogte != null && h.gegenrecht), 'bron, hoogte en Gegenrecht-afleiding')
    assert.ok(p.meta.bronnen.length >= 3)
    const f = p.g.E.f
    assert.ok(f.filter((x) => x && x !== 99).length > f.filter((x) => x === 99).length * 3, 'meeste ferrata-bogen hebben een graad')
    const hoogte = p.g.ne
    assert.ok(Math.min(...hoogte) > 100 && Math.max(...hoogte) < 3900, `knoophoogtes in de Alpen: ${Math.min(...hoogte)}–${Math.max(...hoogte)}`)
  }
})

test('looptijd en hoogtemeters kloppen met een bekende etappe: Vajolet → Santnerpasshütte', () => {
  const p = pakket('rosengarten')
  const t = berekenTocht(p.g, p.data, { huts: [p.hut('^Rifugio Vajolet').id, p.hut('Santnerpass').id] }, COMBI_C)
  const s = t.etappes[0].stats
  assert.ok(!t.etappes[0].fout)
  // Hutten liggen op 2243 en 2734 m: netto +491 m. Gepubliceerd: ongeveer 1,5–2 uur.
  assert.ok(s.op >= 440 && s.op <= 620, `stijgen ${s.op}`)
  assert.ok(s.uren >= 1.2 && s.uren <= 3, `uren ${s.uren}`)
  assert.ok(s.hoogste >= 2700 && s.hoogste <= 2800, `hoogste ${s.hoogste}`)
})

test('graad-limiet en wandelprofiel: geen enkele verbinding overschrijdt ze', () => {
  for (const { id } of GEBIEDEN) {
    const p = pakket(id)
    const hutten = plannbareHutten(p.huts)
    const metA = huttenNetwerk(p.g, hutten, { ...COMBI_C, maxFerrata: 1 }, { maxUren: 6 })
    for (const v of metA) for (const s of [v.ab, v.ba].filter(Boolean)) assert.ok(s.maxFerrata == null || s.maxFerrata <= 1, `${id}: graad ${s.maxFerrata} > A`)
    const wandel = huttenNetwerk(p.g, hutten, WANDEL, { maxUren: 6 })
    for (const v of wandel) for (const s of [v.ab, v.ba].filter(Boolean)) assert.equal(s.ferrata, false)
    const metC = huttenNetwerk(p.g, hutten, COMBI_C, { maxUren: 6 })
    assert.ok(metC.length >= wandel.length * 0.5 && wandel.length > 40, `${id}: netwerk ${metC.length} / wandelnetwerk ${wandel.length}`)
    assert.ok(Math.max(...metC.flatMap((v) => [v.ab, v.ba]).filter(Boolean).map((s) => s.maxFerrata ?? 0)) <= 3)
  }
})

test('netwerk: elke plannbare hut is aan het netwerk gekoppeld', () => {
  for (const { id } of GEBIEDEN) {
    const p = pakket(id)
    const hutten = plannbareHutten(p.huts)
    const net = huttenNetwerk(p.g, hutten, COMBI_C, { maxUren: 8 })
    const gekoppeld = new Set(net.flatMap((v) => [v.a, v.b]))
    const los = hutten.filter((h) => !gekoppeld.has(h.id))
    assert.ok(los.length / hutten.length < 0.1, `${id}: ${los.length} van ${hutten.length} hutten los: ${los.slice(0, 4).map((h) => h.naam)}`)
  }
})

test('een ferrata-etappe loopt écht over de ferrata: geometrie komt overeen met de ruwe OSM-data', () => {
  for (const g of GEBIEDEN) {
    const p = pakket(g.id)
    const raw = fixture(g.osmFixture).filter((e) => e.geometry?.length > 1)
    const lijnen = raw.map((e) => e.geometry.map((q) => [q.lon, q.lat]))
    const dichtbij = (pt) => {
      let min = Infinity
      for (const l of lijnen) for (let i = 0; i < l.length - 1; i++) {
        if (pt[0] < Math.min(l[i][0], l[i + 1][0]) - 0.003 || pt[0] > Math.max(l[i][0], l[i + 1][0]) + 0.003 || pt[1] < Math.min(l[i][1], l[i + 1][1]) - 0.003 || pt[1] > Math.max(l[i][1], l[i + 1][1]) + 0.003) continue
        min = Math.min(min, opLijnstuk(pt, l[i], l[i + 1]).d)
      }
      return min
    }
    const start = p.hut(g.start)
    const r = genereer(p.g, plannbareHutten(p.huts), dalPunten(p), { type: 'hut', id: start.id, n: start.n, naam: start.naam, lon: start.lon, lat: start.lat }, { dagen: g.dagen, maxUurPerDag: 7, vorm: 'lus' }, COMBI_C)
    assert.ok(r.tochten.length >= 1, `${g.id}: geen tochten`)
    let ferrataStukken = 0
    for (const t of r.tochten) {
      const vias = {}
      t.etappes.forEach((e, i) => { if (e.via) vias[i] = [e.via] })
      const tocht = berekenTocht(p.g, p.data, { start: { type: 'hut', id: start.id }, huts: t.huts, eind: { type: 'hut', id: start.id }, vias }, COMBI_C)
      // Het plan opnieuw uitrekenen moet de ferrata-dagen van het voorstel behouden (via-punt op de ferrata).
      assert.equal(tocht.etappes.filter((e) => e.stats?.ferrata).length, t.etappes.filter((e) => e.stats.ferrata).length, 'ferrata-dagen blijven na herberekenen')
      for (const e of tocht.etappes) {
        if (!e.stats?.ferrata) continue
        for (const s of e.segmenten.filter((x) => x.ferrata != null)) {
          ferrataStukken++
          for (const pt of s.lijn) assert.ok(dichtbij(pt) < 12, `${g.id}: punt ${pt.slice(0, 2)} ligt ${dichtbij(pt).toFixed(0)} m van elke OSM-ferrata`)
        }
        const namen = new Set(raw.map((x) => x.tags?.name).filter(Boolean))
        for (const f of e.stats.ferrataLijst) if (f.naam) assert.ok(namen.has(f.naam), `naam "${f.naam}" staat niet in OSM`)
        // De graad op de etappe is nooit hoger dan wat OSM zelf zegt voor een ferrata met die naam.
        for (const f of e.stats.ferrataLijst.filter((x) => x.naam && x.rang != null && !x.afgeleid)) {
          const osmMax = Math.max(...raw.filter((x) => x.tags?.name === f.naam).map((x) => ferrataRang(x.tags.via_ferrata_scale) ?? -1))
          assert.ok(f.rang <= osmMax + 0.01, `${f.naam}: ${f.rang} > OSM ${osmMax}`)
        }
      }
    }
    assert.ok(ferrataStukken > 0, `${g.id}: geen enkel ferrata-stuk getest`)
  }
})

test('generator: dagen, uren, graad-limiet, type en uitleg kloppen', () => {
  for (const g of GEBIEDEN) {
    const p = pakket(g.id)
    const start = p.hut(g.start)
    const o = { dagen: g.dagen, maxUurPerDag: 7, vorm: 'lus' }
    const s = { type: 'hut', id: start.id, n: start.n, naam: start.naam, lon: start.lon, lat: start.lat }
    for (const [modus, prof] of [['combi', COMBI_C], ['wandel', WANDEL], ['ferrata', { ...COMBI_C, modus: 'ferrata' }]]) {
      const r = genereer(p.g, plannbareHutten(p.huts), dalPunten(p), s, o, prof)
      assert.ok(r.tochten.length >= 1, `${g.id}/${modus}: geen tochten`)
      for (const t of r.tochten) {
        assert.equal(t.etappes.length, g.dagen)
        assert.equal(new Set(t.huts).size, g.dagen - 1, 'elke nacht een andere hut')
        assert.ok(t.etappes.every((e) => e.stats.uren <= 7 && e.stats.uren > 0.5))
        assert.ok(t.redenen.length >= 3 && t.redenen.every((x) => x.tekst.length > 10), 'uitleg waarom')
        const fDagen = t.etappes.filter((e) => e.stats.ferrata && e.stats.ferrataM >= 120).length
        if (modus === 'wandel') assert.equal(fDagen, 0)
        if (modus === 'combi') assert.ok(fDagen >= 1 && fDagen < g.dagen, 'combinatie = ferrata én wandeldagen')
        if (modus === 'ferrata') assert.ok(fDagen >= Math.ceil(g.dagen / 2))
        if (modus !== 'wandel') assert.ok((t.totaal.maxFerrata ?? 0) <= 3, 'max graad C')
        assert.ok(t.totaal.hoogste <= 3300)
      }
      assert.deepEqual(r.tochten.map((t) => t.score), [...r.tochten.map((t) => t.score)].sort((a, b) => b - a), 'gerangschikt')
    }
  }
})

test('lineaire tocht eindigt ergens anders dan hij begon', () => {
  const p = pakket('dachstein')
  const start = dalPunten(p).find((x) => /Gosau|Ramsau/i.test(x.naam) && x.soort === 'dorp') || dalPunten(p).find((x) => x.soort === 'dorp')
  const r = genereer(p.g, plannbareHutten(p.huts), dalPunten(p), { type: 'poi', id: start.id, n: start.n, naam: start.naam, lon: start.lon, lat: start.lat }, { dagen: 4, maxUurPerDag: 7, vorm: 'lineair' }, COMBI_C)
  assert.ok(r.tochten.length >= 1)
  for (const t of r.tochten) assert.notEqual(t.eind.n, start.n)
})

test('wandelalternatief: ferrata-stuk wordt omzeild, het alternatief bevat geen ferrata op die plek', () => {
  const p = pakket('rosengarten')
  const t = berekenTocht(p.g, p.data, { huts: [p.hut('Micheluzzi').id, p.hut('^Schlernhaus').id] }, COMBI_C)
  const e = t.etappes[0]
  assert.ok(e.stats.ferrata, 'de snelste route gebruikt de Maximiliansteig')
  assert.ok(e.alt, 'er is een wandelalternatief')
  assert.equal(e.alt.soort, 'ferrata')
  assert.equal(e.alt.stats.ferrata, false)
  assert.ok(e.alt.verschil.uren > 0, 'het alternatief is langzamer')
  const w = berekenTocht(p.g, p.data, { huts: [p.hut('Micheluzzi').id, p.hut('^Schlernhaus').id] }, WANDEL).etappes[0]
  assert.ok(w.stats && !w.stats.ferrata, 'wandelprofiel kan dezelfde etappe zonder ferrata lopen')
})

test('slepen: een via-punt op een ferrata dwingt de route over die ferrata', () => {
  const p = pakket('dachstein')
  const g = p.g
  const groep = ferrataGroepen(g).find((x) => /Laserer/.test(x.naam))
  assert.ok(groep, 'Laserer alpin Steig bestaat')
  const e = groep.bogen[Math.floor(groep.bogen.length / 2)]
  const pts = g.punten(e * 2)
  const via = pts[Math.floor(pts.length / 2)]
  const gablonz = p.hut('Gablonzer')
  const r = berekenTocht(g, p.data, { huts: [gablonz.id, p.hut('Hofpürgl').id], vias: { 0: [[via[0], via[1]]] } }, { ...COMBI_C, maxFerrata: 3 })
  assert.ok(r.etappes[0].codes.some((c) => c >> 1 === e), 'de gesleepte ferrata zit in de route')
  const kost = kostenVoor(g, COMBI_C)
  assert.ok(Number.isFinite(kost[e * 2]) || Number.isFinite(kost[e * 2 + 1]))
})

test('ferrata-dagtochten per hut: Gablonzer Hütte → Laserer alpin Steig, grens wordt gemeld', () => {
  const p = pakket('dachstein')
  const g = p.hut('Gablonzer')
  const lijst = dagtochten(p.g, g, COMBI_C, { maxUren: 8 })
  assert.ok(lijst.some((d) => /Laserer/.test(d.naam)), 'Laserer alpin Steig staat erbij')
  const simony = dagtochten(p.g, p.hut('Simonyh'), COMBI_C, { maxUren: 8 })
  const d = simony.find((x) => /Hunerkogel/.test(x.naam))
  assert.ok(d && d.grensOverschreden, 'Hunerkogel (D) is boven een C-limiet en wordt zo gemarkeerd')
  assert.ok(lijst.every((d2, i) => i === 0 || lijst[i - 1].uren <= d2.uren), 'gesorteerd op tijd')
})

test('Dijkstra: heen en terug zijn consistent en paden zijn aaneengesloten', () => {
  const p = pakket('rosengarten')
  const a = p.hut('^Rifugio Vajolet'); const b = p.hut('Grasleiten')
  const kost = kostenVoor(p.g, COMBI_C)
  const heen = dijkstra(p.g, kost, [{ n: a.n }], { doelen: [b.n] })
  const terug = dijkstra(p.g, kost, [{ n: b.n }], { terug: true, doelen: [a.n] })
  assert.ok(Math.abs(heen.dist[b.n] - terug.dist[a.n]) < 1e-9, 'kosten heen = kosten terug-zoekopdracht')
  const codes = padNaar(p.g, heen.prev, b.n)
  for (let i = 1; i < codes.length; i++) assert.equal(p.g.naar(codes[i - 1]), p.g.van(codes[i]))
  assert.equal(p.g.van(codes[0]), a.n)
  assert.equal(p.g.naar(codes.at(-1)), b.n)
  const s = padStats(p.g, codes, COMBI_C)
  assert.ok(Math.abs(s.afstand - codes.reduce((x, c) => x + p.g.E.l[c >> 1], 0)) < 1)
  assert.ok(routeVia(p.g, COMBI_C, a.n, b.n, []).codes.length > 0)
  void wandelAlternatief
})

test('de rekenkern (worker) geeft dezelfde uitkomst als directe aanroep', () => {
  const p = pakket('dachstein')
  const k = new Rekenkern()
  k.laad({ graph: p.graph, huts: p.huts, poi: p.poi })
  const direct = huttenNetwerk(p.g, plannbareHutten(p.huts), COMBI_C, { maxUren: 5 })
  assert.equal(JSON.stringify(k.netwerk({ profiel: COMBI_C, maxUren: 5 })), JSON.stringify(direct))
  const r = k.genereer({ start: { type: 'hut', id: p.hut('Gablonzer').id, n: p.hut('Gablonzer').n, naam: 'x', lon: 0, lat: 0 }, opts: { dagen: 4, maxUurPerDag: 7 }, profiel: COMBI_C })
  assert.ok(r.tochten.every((t) => t.etappes.every((e) => e.codes === undefined)), 'codes gaan niet over de worker-grens')
})

test('eigen graad: een ferrata zonder OSM-graad wordt bruikbaar na instellen, en terugzetten werkt', () => {
  const p = pakket('dachstein')
  const g = p.g
  const gr = ferrataGroepen(g).find((x) => osmGraad(g, x) == null && x.bogen.length >= 1)
  assert.ok(gr, 'er is een ferrata zonder graad')
  const sleutel = ferrataSleutel(g, gr)
  const e = gr.bogen[0]
  const profiel = { ...COMBI_C, onbekendFerrata: false }
  const toegestaan = () => Number.isFinite(kostenVoor(g, profiel)[e * 2]) || Number.isFinite(kostenVoor(g, profiel)[e * 2 + 1])
  try {
    zetGraden(g, {})
    assert.equal(toegestaan(), false, 'zonder graad geblokkeerd')
    assert.equal(zetGraden(g, { [sleutel]: 2 }), 1)
    assert.equal(toegestaan(), true, 'met eigen graad B toegestaan')
    zetGraden(g, { [sleutel]: 5 })
    assert.equal(toegestaan(), false, 'eigen graad E boven de C-limiet')
    assert.equal(osmGraad(g, ferrataGroepen(g).find((x) => ferrataSleutel(g, x) === sleutel)), null, 'OSM-graad blijft zichtbaar los van de eigen graad')
  } finally {
    zetGraden(g, {})
  }
  assert.equal(toegestaan(), false, 'teruggezet')
})
