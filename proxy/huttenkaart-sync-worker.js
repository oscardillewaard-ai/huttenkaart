// Sync-worker voor Huttenkaart (Cloudflare Workers, gratis laag, met KV).
//
// Eenmalig neerzetten (ook uitgelegd in README.md):
//  1. Cloudflare-dashboard → Workers & Pages → KV → "Create namespace": naam `huttenkaart`.
//  2. Workers & Pages → Create → Worker: plak dit bestand, Deploy.
//  3. Worker → Settings → Bindings → Add → KV namespace: variabele `HUTTEN`, namespace `huttenkaart`.
//  4. Zet het adres (https://….workers.dev) in de app: Meer → Samen bekijken.
// De groepscode (24 tekens, willekeurig) is het enige wachtwoord: wie hem heeft, kan de tochten zien en wijzigen.
// Er staat niets anders in dan tochten (namen, hut-id's, punten): geen account, geen persoonsgegevens.
//
// De samenvoeg-regels staan ook in public/js/merge.js; tests/sync.test.mjs controleert dat beide gelijk zijn.

const MAX_BYTES = 256 * 1024
const MAX_OPSLAG = 1_500_000
const GROEP = /^[A-Za-z0-9_-]{16,64}$/
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }

const sleutel = (w) => JSON.stringify(w) ?? ''
function mergeRegister(a, b) {
  if (!a) return b || null
  if (!b) return a
  if (a.t !== b.t) return a.t > b.t ? a : b
  return sleutel(a.w) >= sleutel(b.w) ? a : b
}
function mergeVelden(a = {}, b = {}) {
  const uit = {}
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const r = mergeRegister(a[k], b[k])
    if (r) uit[k] = r
  }
  return uit
}
function mergeTocht(a, b) {
  if (!a) return b || null
  if (!b) return a
  const weg = Math.max(a.weg || 0, b.weg || 0)
  const eerste = a.gemaakt !== b.gemaakt ? (a.gemaakt < b.gemaakt ? a : b) : a.door <= b.door ? a : b
  const basis = { id: a.id, gemaakt: eerste.gemaakt, door: eerste.door }
  return weg ? { ...basis, weg } : { ...basis, v: mergeVelden(a.v, b.v) }
}
function mergeTochten(a = {}, b = {}) {
  const uit = {}
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) uit[k] = mergeTocht(a[k], b[k])
  return uit
}

// Alleen wat een tocht is: id, maker, tijdstip en registers {w, t}. Rest valt weg.
function schoon(t) {
  if (!t || typeof t !== 'object' || typeof t.id !== 'string' || !/^[\w-]{1,40}$/.test(t.id)) return null
  const basis = { id: t.id, gemaakt: Number(t.gemaakt) || 0, door: String(t.door || '').slice(0, 40) }
  if (t.weg) return { ...basis, weg: Number(t.weg) || 1 }
  const v = {}
  for (const k of ['naam', 'gebied', 'plan', 'profiel', 'notitie', 'boek']) {
    const r = t.v?.[k]
    if (r && Number.isFinite(r.t)) v[k] = { w: r.w, t: r.t }
  }
  return { ...basis, v }
}

// FNV-1a: een korte vingerafdruk van de opgeslagen stand ("rev"), geen teller.
function rev(tekst) {
  let h = 0x811c9dc5
  for (let i = 0; i < tekst.length; i++) { h ^= tekst.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(36)
}

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } })

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    if (url.pathname === '/' || url.pathname === '') {
      return new Response('Huttenkaart sync-worker: in orde. 🏔️', { headers: { 'Content-Type': 'text/plain; charset=utf-8', ...CORS } })
    }
    const m = url.pathname.match(/^\/g\/([A-Za-z0-9_-]+)$/)
    if (!m || !GROEP.test(m[1])) return json({ fout: 'onbekend adres' }, 404)
    if (!env.HUTTEN) return json({ fout: 'KV-binding HUTTEN ontbreekt' }, 500)
    const key = `g:${m[1]}`
    const opgeslagen = JSON.parse((await env.HUTTEN.get(key)) || '{"tochten":{}}')

    if (request.method === 'GET') {
      const huidig = rev(JSON.stringify(opgeslagen.tochten))
      if (url.searchParams.get('sinds') === huidig) return json({ onveranderd: true, rev: huidig })
      return json({ rev: huidig, tochten: opgeslagen.tochten })
    }
    if (request.method === 'PUT') {
      const tekst = await request.text()
      if (tekst.length > MAX_BYTES) return json({ fout: 'te groot' }, 413)
      let inkomend
      try { inkomend = JSON.parse(tekst).tochten } catch { return json({ fout: 'geen geldige JSON' }, 400) }
      const schoonIn = {}
      for (const t of Object.values(inkomend || {})) { const s = schoon(t); if (s) schoonIn[s.id] = s }
      const samen = mergeTochten(opgeslagen.tochten, schoonIn)
      const nieuw = JSON.stringify({ tochten: samen })
      if (nieuw.length > MAX_OPSLAG) return json({ fout: 'groep zit vol' }, 413)
      if (JSON.stringify(opgeslagen.tochten) !== JSON.stringify(samen)) await env.HUTTEN.put(key, nieuw)
      return json({ rev: rev(JSON.stringify(samen)), tochten: samen })
    }
    return json({ fout: 'methode niet toegestaan' }, 405)
  },
}
