import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeTocht, mergeTochten, importeer, mergeRegister } from '../public/js/merge.js'
import { kanoniek } from '../public/js/sync.js'
import { schoonTocht, schoonStaat, beginStaat, schoonSync } from '../public/js/validate.js'

let seed = 7
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const kies = (l) => l[Math.floor(rnd() * l.length)]
const tocht = (id, door) => ({
  id, gemaakt: 1000, door,
  v: {
    naam: { w: kies(['A', 'B', 'C']), t: Math.floor(rnd() * 5) },
    plan: { w: { huts: kies([['x'], ['x', 'y'], []]) }, t: Math.floor(rnd() * 5) },
    notitie: { w: kies(['', 'hoi']), t: Math.floor(rnd() * 5) },
  },
  ...(rnd() < 0.15 ? { weg: 3 } : {}),
})
const J = JSON.stringify

test('samenvoegen is commutatief, associatief en idempotent', () => {
  for (let i = 0; i < 300; i++) {
    const a = tocht('t1', 'oscar'); const b = tocht('t1', 'vriendin'); const c = tocht('t1', 'oscar')
    assert.equal(J(mergeTocht(a, b)), J(mergeTocht(b, a)), 'commutatief')
    assert.equal(J(mergeTocht(mergeTocht(a, b), c)), J(mergeTocht(a, mergeTocht(b, c))), 'associatief')
    assert.equal(kanoniek(mergeTocht(mergeTocht(a, a), a)), kanoniek(mergeTocht(a, a)), 'idempotent')
  }
})

test('een grafsteen wint van elke bewerking, ook van een nieuwere', () => {
  const levend = { id: 't', gemaakt: 1, door: 'a', v: { naam: { w: 'Nieuw', t: 999 } } }
  const weg = { id: 't', gemaakt: 1, door: 'a', weg: 5 }
  assert.ok(mergeTocht(levend, weg).weg)
  assert.ok(mergeTocht(weg, levend).weg)
})

test('twee telefoons passen verschillende velden aan: beide blijven bewaard', () => {
  const a = { id: 't', gemaakt: 1, door: 'o', v: { naam: { w: 'Nieuwe naam', t: 10 }, plan: { w: { huts: ['x'] }, t: 1 } } }
  const b = { id: 't', gemaakt: 1, door: 'o', v: { naam: { w: 'Oude naam', t: 2 }, plan: { w: { huts: ['x', 'y'] }, t: 20 } } }
  const m = mergeTocht(a, b)
  assert.equal(m.v.naam.w, 'Nieuwe naam')
  assert.deepEqual(m.v.plan.w.huts, ['x', 'y'])
})

test('gelijk tijdstip: vaste keuze, op elke telefoon dezelfde', () => {
  const r1 = { w: 'a', t: 5 }; const r2 = { w: 'b', t: 5 }
  assert.deepEqual(mergeRegister(r1, r2), mergeRegister(r2, r1))
})

test('importeren voegt samen en telt nieuwe tochten', () => {
  const s = beginStaat()
  s.tochten.t1 = schoonTocht({ id: 't1', gemaakt: 1, door: 'o', v: {} })
  const { staat, nieuw } = importeer(s, { tochten: { t1: s.tochten.t1, t2: { id: 't2', gemaakt: 2, door: 'v', v: {} } } })
  assert.equal(nieuw, 1)
  assert.deepEqual(Object.keys(staat.tochten), ['t1', 't2'])
  assert.equal(Object.keys(mergeTochten(s.tochten, s.tochten)).length, 1)
})

test('validatie: kapotte of vreemde opslag crasht nooit', () => {
  assert.equal(schoonStaat(null), null)
  assert.equal(schoonStaat('tekst'), null)
  const s = schoonStaat({ apparaat: { profiel: { modus: 'raar', maxFerrata: 99, tempo: -4 }, lagen: 5 }, tochten: { a: { id: 'a', v: { plan: { w: { huts: [1, 'x'], vias: { 0: [[1, 2], 'x'], 99999: [] } }, t: 1 } } }, b: 'kapot' } })
  assert.equal(s.apparaat.profiel.modus, 'combi')
  assert.ok(s.apparaat.profiel.maxFerrata <= 6 && s.apparaat.profiel.tempo >= 0.6)
  assert.deepEqual(Object.keys(s.tochten), ['a'])
  assert.deepEqual(s.tochten.a.v.plan.w.huts, ['x'])
  assert.deepEqual(Object.keys(s.tochten.a.v.plan.w.vias), ['0'])
})

test('wandelprofiel heeft geen ferrata-limiet', () => {
  const s = schoonStaat({ apparaat: { profiel: { modus: 'wandel', maxFerrata: 3 } }, tochten: {} })
  assert.equal(s.apparaat.profiel.maxFerrata, null)
})

test('sync-instellingen: alleen https en een lange code', () => {
  assert.deepEqual(schoonSync({ u: 'http://x.nl', r: 'kort' }), { u: '', r: '', rev: '' })
  const ok = schoonSync({ u: 'https://w.workers.dev/', r: 'A'.repeat(24) })
  assert.equal(ok.u, 'https://w.workers.dev')
})
