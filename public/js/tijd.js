// Looptijd. Wandelen volgens DIN 33466 / de formule van het Alpenverein (DAV),
// die ook het SAC gebruikt: horizontaal 4 km/u, omhoog 300 m/u, omlaag 500 m/u;
// de kleinste van "horizontaal" en "verticaal" telt voor de helft mee.
//   tijd = max(H, V) + ½ · min(H, V)
// Via ferrata is een AANNAME (geen norm): de stijgsnelheid daalt met de graad,
// zie FERRATA_STIJG. Het zijn richtwaarden voor een gemiddelde tocht met
// zelfzekering; een vol, langzaam of nat ferratastuk duurt langer.

export const WANDEL = { horizontaal: 4, op: 300, af: 500 }

// Hm per uur omhoog op een ferrata, naar rang (A=1 … F=6); afdaling gaat 1,5× zo snel.
const FERRATA_STIJG = { 0: 350, 1: 320, 2: 280, 3: 240, 4: 200, 5: 160, 6: 120 }
const FERRATA_HOR = 2.5 // km/u

export function ferrataSnelheid(rang) {
  const r = rang == null ? 3 : Math.min(6, Math.max(0, rang))
  const lo = Math.floor(r)
  const hi = Math.ceil(r)
  const op = FERRATA_STIJG[lo] + (FERRATA_STIJG[hi] - FERRATA_STIJG[lo]) * (r - lo)
  return { horizontaal: FERRATA_HOR, op, af: op * 1.5 }
}

/** Uren voor een stuk: afstand in m, op en af in hm. `tempo` > 1 is sneller. */
export function uren(afstandM, op, af, { tempo = 1, snelheid = WANDEL } = {}) {
  const h = afstandM / 1000 / snelheid.horizontaal
  const v = op / snelheid.op + af / snelheid.af
  return (Math.max(h, v) + 0.5 * Math.min(h, v)) / tempo
}

/** 3,75 → "3 u 45 min"; onder het uur "40 min". */
export function tijdTekst(u) {
  const min = Math.round(u * 60 / 5) * 5
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} u` : `${h} u ${String(m).padStart(2, '0')} min`
}

export const kmTekst = (m) => `${(m / 1000).toFixed(m < 10_000 ? 1 : 0).replace('.', ',')} km`
export const hmTekst = (m) => `${Math.round(m).toLocaleString('nl-NL')} m`
