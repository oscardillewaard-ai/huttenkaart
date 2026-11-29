// Samenvoegen van tochten (puur). Per veld wint de jongste wijziging: past de een
// de naam aan terwijl de ander een hut toevoegt, dan blijven beide bewaard. Bij
// een gelijk tijdstip kiezen we vast op de JSON van de waarde, zodat elke telefoon
// hetzelfde kiest. Daardoor is samenvoegen commutatief, associatief en idempotent
// (tests/merge.test.mjs). Een grafsteen (`weg`) wint van elke bewerking.

const sleutel = (w) => JSON.stringify(w) ?? ''

export function mergeRegister(a, b) {
  if (!a) return b || null
  if (!b) return a
  if (a.t !== b.t) return a.t > b.t ? a : b
  return sleutel(a.w) >= sleutel(b.w) ? a : b
}

export function mergeVelden(a = {}, b = {}) {
  const uit = {}
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const r = mergeRegister(a[k], b[k])
    if (r) uit[k] = r
  }
  return uit
}

export function mergeTocht(a, b) {
  if (!a) return b || null
  if (!b) return a
  const weg = Math.max(a.weg || 0, b.weg || 0)
  const eerste = a.gemaakt !== b.gemaakt ? (a.gemaakt < b.gemaakt ? a : b) : a.door <= b.door ? a : b
  const basis = { id: a.id, gemaakt: eerste.gemaakt, door: eerste.door }
  if (weg) return { ...basis, weg }
  return { ...basis, v: mergeVelden(a.v, b.v) }
}

export function mergeTochten(a = {}, b = {}) {
  const uit = {}
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) uit[k] = mergeTocht(a[k], b[k])
  return uit
}

/** Een back-up samenvoegen met de eigen stand (importeren voegt samen). */
export function importeer(staat, backup) {
  const voor = Object.keys(staat.tochten).length
  const tochten = mergeTochten(staat.tochten, backup.tochten || {})
  return { staat: { ...staat, tochten }, nieuw: Object.keys(tochten).length - voor }
}
