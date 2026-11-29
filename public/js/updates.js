// Updates komen vanzelf binnen (afspraak van Tarapp): de service worker is network-first,
// we vragen om een update als de app weer zichtbaar wordt (iOS houdt hem vaak op de
// achtergrond open) en herladen pas als er niets open staat: geen venster, geen
// sleepbeweging, geen invulveld in gebruik (`reloadWhenIdle`).
import { APP_VERSION } from './versie.js'

let reg = null
let wacht = false

/** Is de gebruiker ergens mee bezig? Dan herladen we nu niet. */
export function bezig() {
  const a = document.activeElement
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true
  if (document.querySelector('.leaflet-dragging, .leaflet-marker-dragging')) return true
  return !!window.__bezig
}

export function herlaadAlsRustig() {
  if (wacht) return
  wacht = true
  const probeer = () => {
    if (bezig()) return setTimeout(probeer, 1500)
    location.reload()
  }
  probeer()
}

export async function registreer() {
  if (!('serviceWorker' in navigator)) return
  const eerste = !navigator.serviceWorker.controller
  try {
    reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
  } catch {
    return
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (eerste && !window.__updateGevraagd) return // allereerste installatie: niet herladen
    herlaadAlsRustig()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') reg?.update().catch(() => {})
  })
}

/** "Nu bijwerken": alleen onze app-cache wissen (nooit localStorage), update ophalen, herladen. */
export async function nuBijwerken() {
  window.__updateGevraagd = true
  try {
    for (const k of await caches.keys()) if (k.startsWith('huttenkaart-')) await caches.delete(k)
    await reg?.update()
  } catch {
    // offline: dan herladen we gewoon
  }
  location.reload()
}

export const versie = () => APP_VERSION
