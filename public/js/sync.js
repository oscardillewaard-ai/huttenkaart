// Samen bekijken: één groepscode voor jou en je vriendin, via een eigen Cloudflare
// Worker met KV (proxy/huttenkaart-sync-worker.js). Geen DOM en geen opslag:
// fetch, opslag en tijd komen van buiten (app.js), zodat dit ook in Node draait
// (tests/sync.test.mjs).
//
// Per ronde: wat lokaal nieuwer is dan de server gaat mee (PUT), anders peilen
// we (GET ?sinds=<rev>). Na elk antwoord voegen we samen met de eigen stand.
import { mergeTochten } from './merge.js'
import { schoonTocht } from './validate.js'

const J = JSON.stringify

/** JSON met gesorteerde sleutels: twee gelijke standen geven altijd dezelfde tekst. */
export function kanoniek(x) {
  return J(x, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v))
}
export const PEIL_MS = 15_000
export const BUNDEL_MS = 1500

const naarB64url = (str) => {
  let bin = ''
  for (const b of new TextEncoder().encode(str)) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const vanB64url = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))

/** Lange, willekeurige groepscode: 18 bytes = 24 tekens. De code is het enige wachtwoord. */
export function nieuweCode() {
  const b = globalThis.crypto.getRandomValues(new Uint8Array(18))
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export const maakKoppel = (basis, { u, r }) => `${basis}#koppel=${naarB64url(J({ u, r }))}`

/** Leest `#koppel=…` uit een hash: {u, r} of null. */
export function leesKoppel(hash) {
  const m = String(hash || '').match(/koppel=([A-Za-z0-9_-]+)/)
  if (!m) return null
  try {
    const x = JSON.parse(vanB64url(m[1]))
    if (typeof x.u === 'string' && /^https:\/\//.test(x.u) && typeof x.r === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(x.r)) return { u: x.u.replace(/\/+$/, ''), r: x.r }
  } catch {
    // ongeldige link
  }
  return null
}

/** Wat heeft `lokaal` nieuwer dan `server`? Alleen die tochten gaan mee. */
export function verschil(lokaal, server = {}) {
  const uit = {}
  for (const [id, t] of Object.entries(lokaal)) {
    const daar = server[id]
    if (!daar || kanoniek(mergeTochten({ [id]: t }, { [id]: daar })[id]) !== kanoniek(daar)) uit[id] = t
  }
  return uit
}

export function schoneTochten(x) {
  const uit = {}
  if (x && typeof x === 'object') for (const t of Object.values(x)) { const s = schoonTocht(t); if (s) uit[s.id] = s }
  return uit
}

/**
 * Eén synchronisatieronde. Geeft {tochten, rev, veranderd, status} terug; gooit niet bij netwerkfouten.
 * @param {{u:string, r:string, rev:string}} sync
 * @param {object} lokaal huidige tochten
 * @param {typeof fetch} doeFetch
 */
export async function ronde(sync, lokaal, doeFetch, server = null) {
  if (!sync.u || !sync.r) return { tochten: lokaal, rev: sync.rev, veranderd: false, status: 'uit' }
  const url = `${sync.u}/g/${sync.r}`
  try {
    const nieuwer = verschil(lokaal, server || {})
    let res
    if (Object.keys(nieuwer).length) res = await doeFetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: J({ tochten: nieuwer }) })
    else res = await doeFetch(`${url}?sinds=${encodeURIComponent(sync.rev || '')}`)
    if (!res.ok) return { tochten: lokaal, rev: sync.rev, veranderd: false, status: `fout ${res.status}` }
    const j = await res.json()
    if (j.onveranderd) return { tochten: lokaal, rev: sync.rev, veranderd: false, status: 'ok', server }
    const dienst = schoneTochten(j.tochten)
    const samen = mergeTochten(lokaal, dienst)
    return { tochten: samen, rev: j.rev || '', veranderd: kanoniek(samen) !== kanoniek(lokaal), status: 'ok', server: dienst }
  } catch {
    return { tochten: lokaal, rev: sync.rev, veranderd: false, status: 'offline' }
  }
}
