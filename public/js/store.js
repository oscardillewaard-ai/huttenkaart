// Opslag in localStorage onder één vaste sleutel die nooit meer verandert, zodat
// geïnstalleerde apps hun tochten houden bij elke update (zoals Tarapp: `sportagenda.v1`).
// Alle apps op dit domein delen één localStorage: houd het klein (alleen tekst).
import { beginStaat, schoonStaat, schoonSync } from './validate.js'

export const KEY = 'huttenkaart.v1'
export const SYNC_KEY = 'huttenkaart.sync' // sync-adres en groepscode: buiten de back-up

export function laad() {
  let raw = null
  try {
    raw = localStorage.getItem(KEY)
    if (raw) {
      const schoon = schoonStaat(JSON.parse(raw))
      if (schoon) return { staat: schoon, nieuw: false }
    }
  } catch {
    // kapotte JSON of geblokkeerde opslag: hieronder opnieuw beginnen
  }
  if (raw) {
    try { localStorage.setItem(`${KEY}.kapot`, raw) } catch { /* geen ruimte */ }
  }
  return { staat: beginStaat(), nieuw: true }
}

let laatsteFout = 0
export function bewaar(staat, opFout) {
  try {
    localStorage.setItem(KEY, JSON.stringify(staat))
    return true
  } catch {
    if (Date.now() - laatsteFout > 60_000) {
      laatsteFout = Date.now()
      opFout?.()
    }
    return false
  }
}

export function laadSync() {
  try {
    return schoonSync(JSON.parse(localStorage.getItem(SYNC_KEY)))
  } catch {
    return schoonSync(null)
  }
}

export function bewaarSync(s) {
  try {
    localStorage.setItem(SYNC_KEY, JSON.stringify(s))
    return true
  } catch {
    return false
  }
}
