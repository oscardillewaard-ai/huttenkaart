// Twee "telefoons" en de echte worker-code met een nep-KV: ze moeten op dezelfde stand uitkomen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../proxy/huttenkaart-sync-worker.js'
import { ronde, nieuweCode, maakKoppel, leesKoppel, verschil, kanoniek } from '../public/js/sync.js'
import { mergeTochten } from '../public/js/merge.js'
import { schoonTocht } from '../public/js/validate.js'

const nepKv = () => { const m = new Map(); return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v) }, m } }
const maakServer = () => {
  const env = { HUTTEN: nepKv() }
  const doeFetch = (url, opt = {}) => worker.fetch(new Request(url, opt), env)
  return { env, doeFetch }
}
const tocht = (id, naam, t, door = 'o') => schoonTocht({ id, gemaakt: 1, door, v: { naam: { w: naam, t }, gebied: { w: 'r', t }, plan: { w: { start: null, huts: [], eind: null, vias: {} }, t }, profiel: { w: { modus: 'combi' }, t }, notitie: { w: '', t }, boek: { w: {}, t } } })

test('twee telefoons komen via de worker op dezelfde stand uit', async () => {
  const { doeFetch } = maakServer()
  const code = nieuweCode()
  assert.equal(code.length, 24)
  const cfg = { u: 'https://w.example', r: code, rev: '' }
  let a = { t1: tocht('t1', 'Rosengarten', 1) }
  let b = { t2: tocht('t2', 'Dachstein', 2, 'v') }
  const ra = await ronde(cfg, a, doeFetch); a = ra.tochten
  const rb = await ronde(cfg, b, doeFetch); b = rb.tochten
  const ra2 = await ronde(cfg, a, doeFetch); a = ra2.tochten
  assert.deepEqual(Object.keys(a), ['t1', 't2'])
  assert.equal(kanoniek(a), kanoniek(b))
})

test('gelijktijdige wijzigingen: jongste per veld wint; verwijderen wint', async () => {
  const { doeFetch } = maakServer()
  const cfg = { u: 'https://w.example', r: nieuweCode(), rev: '' }
  let a = { t1: tocht('t1', 'Oud', 1) }
  await ronde(cfg, a, doeFetch)
  let b = (await ronde(cfg, {}, doeFetch)).tochten
  a = { t1: { ...a.t1, v: { ...a.t1.v, naam: { w: 'Nieuw van A', t: 10 } } } }
  b = { t1: { ...b.t1, v: { ...b.t1.v, notitie: { w: 'notitie van B', t: 11 } } } }
  a = (await ronde(cfg, a, doeFetch)).tochten
  b = (await ronde(cfg, b, doeFetch)).tochten
  a = (await ronde(cfg, a, doeFetch)).tochten
  assert.equal(a.t1.v.naam.w, 'Nieuw van A')
  assert.equal(a.t1.v.notitie.w, 'notitie van B')
  assert.equal(kanoniek(a), kanoniek(b))
  b = { t1: { id: 't1', gemaakt: 1, door: 'o', weg: 50 } }
  await ronde(cfg, b, doeFetch)
  a = (await ronde(cfg, a, doeFetch)).tochten
  assert.ok(a.t1.weg)
})

test('de worker voegt hetzelfde samen als de app', async () => {
  const { env, doeFetch } = maakServer()
  const r = nieuweCode()
  const x = { t1: tocht('t1', 'X', 3) }; const y = { t1: tocht('t1', 'Y', 4), t2: tocht('t2', 'Z', 1) }
  await doeFetch(`https://w/g/${r}`, { method: 'PUT', body: JSON.stringify({ tochten: x }) })
  const res = await (await doeFetch(`https://w/g/${r}`, { method: 'PUT', body: JSON.stringify({ tochten: y }) })).json()
  assert.equal(kanoniek(res.tochten), kanoniek(mergeTochten(x, y)))
  assert.ok(env.HUTTEN.m.size === 1)
})

test('worker: slechte codes, grote berichten en vreemde velden', async () => {
  const { doeFetch } = maakServer()
  assert.equal((await doeFetch('https://w/g/kort')).status, 404)
  assert.equal((await doeFetch(`https://w/g/${nieuweCode()}`, { method: 'PUT', body: 'x'.repeat(300_000) })).status, 413)
  assert.equal((await doeFetch(`https://w/g/${nieuweCode()}`, { method: 'PUT', body: 'geen json' })).status, 400)
  const r = nieuweCode()
  const res = await (await doeFetch(`https://w/g/${r}`, { method: 'PUT', body: JSON.stringify({ tochten: { t1: { ...tocht('t1', 'ok', 1), geheim: 'x', v: { ...tocht('t1', 'ok', 1).v, vreemd: { w: 1, t: 1 } } } } }) })).json()
  assert.equal(res.tochten.t1.geheim, undefined)
  assert.equal(res.tochten.t1.v.vreemd, undefined)
})

test('peilen: ongewijzigd antwoord als er niets nieuws is', async () => {
  const { doeFetch } = maakServer()
  const cfg = { u: 'https://w.example', r: nieuweCode(), rev: '' }
  const a = { t1: tocht('t1', 'A', 1) }
  const r1 = await ronde(cfg, a, doeFetch)
  const r2 = await ronde({ ...cfg, rev: r1.rev }, r1.tochten, doeFetch, r1.server)
  assert.equal(r2.veranderd, false)
  assert.equal(r2.status, 'ok')
})

test('offline en geen koppeling gooien niet', async () => {
  const stuk = async () => { throw new Error('geen netwerk') }
  assert.equal((await ronde({ u: 'https://w', r: nieuweCode(), rev: '' }, {}, stuk)).status, 'offline')
  assert.equal((await ronde({ u: '', r: '', rev: '' }, {}, stuk)).status, 'uit')
})

test('koppel-link is omkeerbaar en weigert rommel', () => {
  const k = { u: 'https://huttenkaart.example.workers.dev', r: nieuweCode() }
  assert.deepEqual(leesKoppel(maakKoppel('https://x.nl/huttenkaart/', k)), k)
  assert.equal(leesKoppel('#koppel=%%%'), null)
  assert.equal(leesKoppel('#koppel=' + Buffer.from(JSON.stringify({ u: 'http://onveilig', r: 'x' })).toString('base64url')), null)
  assert.deepEqual(verschil({ a: tocht('a', 'x', 1) }, { a: tocht('a', 'x', 1) }), {})
})
