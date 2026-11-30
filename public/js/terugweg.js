// Terug naar de auto bij een lineaire tocht: ov via Transitous (gratis, open-source MOTIS-planner), lift en een
// taxi-indicatie. Transitous-voorwaarden (gecontroleerd 30 nov 2026, transitous.org/api): open-source en niet-
// commercieel project, weinig verzoeken (alleen op knopdruk, nooit automatisch herhaald), bronvermelding met
// link naar transitous.org/sources. Vanuit de browser stuurt die zelf een Referer mee.
import { afstand } from './geo.js'

export const TRANSITOUS = 'https://api.transitous.org/api/v5/plan'
export const TRANSITOUS_BRON = 'https://transitous.org/sources/'

/**
 * Dienstregelingen liggen meestal maar weken tot maanden vooruit vast. Ligt de tocht verder weg, dan rekenen we
 * met dezelfde weekdag in de eerstvolgende week en zeggen we dat erbij.
 */
export function plandatum(isoDag, vandaag = new Date()) {
  const dag = isoDag ? new Date(`${isoDag}T12:00:00Z`) : new Date(vandaag)
  const verschil = (dag - vandaag) / 864e5
  // Gemeten (30 nov 2026): Transitous kent ongeveer 12 dagen vooruit. Verder weg: dezelfde weekdag binnen 2–8 dagen.
  if (verschil >= 0 && verschil <= 10) return { datum: dag.toISOString().slice(0, 10), vervangend: false }
  const d = new Date(vandaag)
  d.setUTCDate(d.getUTCDate() + 2)
  while (d.getUTCDay() !== dag.getUTCDay()) d.setUTCDate(d.getUTCDate() + 1)
  return { datum: d.toISOString().slice(0, 10), vervangend: true }
}

/** Vraagt Transitous om reizen van `van` naar `naar` ([lon, lat]) rond `datum` (ISO) vanaf `uur` (lokaal ~UTC+1/2). */
export async function ovReis(van, naar, datum, { uur = 14, doeFetch = fetch } = {}) {
  const tijd = `${datum}T${String(uur - 2).padStart(2, '0')}:00:00Z`
  const url = `${TRANSITOUS}?fromPlace=${van[1].toFixed(5)},${van[0].toFixed(5)}&toPlace=${naar[1].toFixed(5)},${naar[0].toFixed(5)}&time=${tijd}`
  const res = await doeFetch(url)
  if (!res.ok) throw new Error(`Transitous: ${res.status}`)
  const j = await res.json()
  return (j.itineraries || []).slice(0, 3).map((it) => ({
    vertrek: it.startTime,
    aankomst: it.endTime,
    minuten: Math.round(it.duration / 60),
    overstappen: it.transfers ?? Math.max(0, it.legs.filter((l) => l.mode !== 'WALK').length - 1),
    stappen: it.legs.map((l) => ({ soort: l.mode, lijn: l.routeShortName || l.headsign || null, van: l.from?.name, naar: l.to?.name, minuten: Math.round((l.duration || 0) / 60) })),
  }))
}

/** Taxi-indicatie (SCHATTING): wegafstand ≈ 1,4 × hemelsbreed in de bergen, €3/km + €6 instap, 45 km/u gemiddeld. */
export function taxiIndicatie(van, naar) {
  const km = (afstand(van, naar) / 1000) * 1.4
  return { km: Math.round(km), bedrag: Math.round(6 + km * 3), minuten: Math.round((km / 45) * 60), schatting: true }
}
