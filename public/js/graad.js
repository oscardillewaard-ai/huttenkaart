// Moeilijkheidsgraden: via ferrata (OSM via_ferrata_scale 0–6 en de letters
// A–F van Schall/Hüsler) en bergpaden (sac_scale T1–T6). Puur, zonder DOM.
//
// Afspraak voor de rang van een ferrata (getal, vergelijkbaar):
//   0 = lichter dan A (K0, een gezekerd wandelpad)   1 = A (K1)   2 = B (K2)
//   3 = C (K3)   4 = D (K4)   5 = E (K5)   6 = F (K6)
// OSM schrijft ook "2+" of "3-" (ongeveer een halve stap) en soms letters ("C").
// Een onbekende graad is `null`, nooit stilletjes 0: de app toont hem als
// "graad onbekend" en laat de gebruiker kiezen of zulke stukken mogen.

const LETTERS = 'ABCDEF'

/** Eén losse waarde ("2+", "C", "K3", "B/C") → rang of null. */
function eenWaarde(w) {
  const s = String(w).trim().toUpperCase().replace(/\s+/g, '')
  if (!s) return null
  // "B/C" of "B-C" (twee letters of cijfers): de zwaarste telt.
  const bereik = s.match(/^([A-F0-6])[/–-]([A-F0-6])$/)
  if (bereik) {
    const a = eenWaarde(bereik[1])
    const b = eenWaarde(bereik[2])
    return a == null || b == null ? null : Math.max(a, b)
  }
  const m = s.match(/^K?([0-6]|[A-F])([+-])?$/)
  if (!m) return null
  const basis = /[0-6]/.test(m[1]) ? Number(m[1]) : LETTERS.indexOf(m[1]) + 1
  const stap = m[2] === '+' ? 0.5 : m[2] === '-' ? -0.5 : 0
  return Math.min(6, Math.max(0, basis + stap))
}

/** OSM-waarde (kan "3;4" zijn) → rang (0–6, ook halve) of null als onbekend. */
export function ferrataRang(waarde) {
  if (waarde == null || waarde === '') return null
  const delen = String(waarde).split(';').map(eenWaarde)
  if (delen.some((d) => d == null)) return null
  return Math.max(...delen)
}

/** Rang → "C", "B/C", "0", "0+" … (halve stappen als "B/C"). */
export function ferrataLabel(rang) {
  if (rang == null) return 'onbekend'
  // 0 en 0+ zijn in OSM gezekerde paden (kabel als leuning, meestal geen klettersteigset nodig), lichter dan A
  if (rang <= 0) return '0'
  if (rang < 1) return '0+'
  const lo = Math.floor(rang)
  if (rang === lo) return LETTERS[lo - 1]
  return `${LETTERS[lo - 1] ?? 'A'}/${LETTERS[lo] ?? 'F'}`
}

/** "C (K3)": letter plus de K-schaal van het Alpenverein. */
export function ferrataLabelLang(rang) {
  if (rang == null) return 'graad onbekend'
  if (rang < 1) return `${ferrataLabel(rang)} (gezekerd pad)`
  const k = Number.isInteger(rang) ? `K${rang}` : `K${Math.floor(rang)}–K${Math.ceil(rang)}`
  return `${ferrataLabel(rang)} (${k})`
}

/** Letter A–F (of "A−") → rang, voor de keuzelijst "max. graad". */
export function rangVanLetter(letter) {
  if (letter === 'A−') return 0
  const i = LETTERS.indexOf(String(letter).toUpperCase())
  return i < 0 ? null : i + 1
}

// ---- Kodering in de graaf (kleine gehele getallen) ----
// f = 0: geen ferrata; 1…13: rang × 2 + 1 (0 → 1, 3 → 7, 6 → 13); 99: ferrata, graad onbekend.
export const F_ONBEKEND = 99
export const codeFerrata = (rang) => (rang == null ? F_ONBEKEND : Math.round(rang * 2) + 1)
export const rangVanCode = (f) => (f === 0 || f === F_ONBEKEND ? null : (f - 1) / 2)

const SAC = {
  strolling: 1,
  hiking: 1,
  mountain_hiking: 2,
  demanding_mountain_hiking: 3,
  alpine_hiking: 4,
  demanding_alpine_hiking: 5,
  difficult_alpine_hiking: 6,
}

/** sac_scale-tekst → 1…6 (T1–T6), 0 als onbekend. */
export function sacCode(waarde) {
  if (!waarde) return 0
  const eerste = String(waarde).split(';')[0].trim()
  const t = eerste.match(/^T([1-6])$/i)
  if (t) return Number(t[1])
  return SAC[eerste] ?? 0
}

export const sacLabel = (code) => (code ? `T${code}` : 'onbekend')

/** Alle graden van een stuk samengevat voor de tekst: "C, T4". */
export function graadTekst({ ferrata, sac }) {
  const delen = []
  if (ferrata != null && ferrata !== false) delen.push(typeof ferrata === 'number' ? ferrataLabel(ferrata) : 'ferrata')
  if (sac) delen.push(sacLabel(sac))
  return delen.join(', ') || 'T1'
}
