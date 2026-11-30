// Een etappe: een pad door de graaf tussen twee punten, met cijfers, lijn,
// hoogteprofiel, en een wandelalternatief voor het moeilijkste stuk.
import { afstand } from './geo.js'
import { F_ONBEKEND, rangVanCode } from './graad.js'
import { boogToegestaan, dijkstra, ferrataRangVoor, isGezekerd, kostenVoor, LIFT, LIFT_WACHT_MIN, padNaar, STANDAARD_PROFIEL } from './graaf.js'
import { ferrataSnelheid, uren, WANDEL } from './tijd.js'

const HUT_PAD_M_PER_UUR = 3500 // het stukje van de hut naar het pad

/** Cijfers van een pad (lijst codes). Zie tijd.js voor de formule. */
export function padStats(g, codes, p = STANDAARD_PROFIEL, { extraM = 0 } = {}) {
  const E = g.E
  let afst = extraM
  let op = 0
  let af = 0
  let wandel = { l: 0, op: 0, af: 0 }
  let fer = { l: 0, op: 0, af: 0 }
  let maxSac = 0
  let maxFer = null
  let ferrata = false
  let ferOnbekend = false
  let wegM = 0
  let hoogste = -Infinity
  let laagste = Infinity
  const namen = []
  const ferrataLijst = []
  let huidige = null
  // DIN 33466 per deelstuk: aaneengesloten stukken met dezelfde soort (wandel/ferrata) en richting (op/af)
  const delen = []
  let deel = null
  let gletsjerM = 0
  let ladders = 0
  let gezekerdM = 0
  const gezekerd = []
  const liften = []
  for (const code of codes) {
    const e = code >> 1
    if (E.k[e] === LIFT) {
      const [lo, la] = g.opAf(code)
      liften.push({ i: E.lift[e], min: E.lm[e], op: lo, af: la, omhoog: lo > la })
      deel = null
      continue
    }
    const l = E.l[e]
    const [o, a] = g.opAf(code)
    afst += l
    op += o
    af += a
    const gez = isGezekerd(g, e)
    const f = gez ? 0 : E.f[e] // gezekerd pad telt als wandelen (met een eigen teller)
    if (gez) { gezekerdM += l; if (!gezekerd.includes(g.naam(e) || 'gezekerde passage')) gezekerd.push(g.naam(e) || 'gezekerde passage') }
    if (E.gl) gletsjerM += E.gl[e]
    if (E.ld && E.ld[e]) ladders++
    const soort = f ? 'f' : 'w'
    const richting = Math.abs(o - a) >= 15 ? (o > a ? 'op' : 'af') : deel?.richting ?? (o >= a ? 'op' : 'af') // kleine golfjes horen bij het lopende deel
    if (!deel || deel.soort !== soort || deel.richting !== richting) delen.push((deel = { soort, richting, l: 0, op: 0, af: 0, rang: null }))
    deel.l += l
    deel.op += o
    deel.af += a
    if (f) { const rr = ferrataRangVoor(g, e, p) ?? 3; if (deel.rang == null || rr > deel.rang) deel.rang = rr }
    if (f) {
      ferrata = true
      fer.l += l
      fer.op += o
      fer.af += a
      const r = f === F_ONBEKEND ? null : rangVanCode(f)
      if (f === F_ONBEKEND) ferOnbekend = true
      else if (maxFer == null || r > maxFer) maxFer = r
      const naam = g.naam(e)
      const fid = E.fr ? E.fr[e] - 1 : -1
      if (!huidige || (fid >= 0 && huidige.fr >= 0 ? huidige.fr !== fid : huidige.naam !== naam)) {
        huidige = { naam, rang: r, m: 0, onbekend: r == null, afgeleid: r == null && E.fa ? (E.fa[e] ? rangVanCode(E.fa[e]) : null) : null, fr: E.fr ? E.fr[e] - 1 : -1, op: 0, af: 0 }
        ferrataLijst.push(huidige)
      }
      huidige.m += l
      huidige.op += o
      huidige.af += a
      if (r != null && (huidige.rang == null || r > huidige.rang)) huidige.rang = r
      if (r == null) huidige.onbekend = true
    } else {
      huidige = null
      wandel.l += l
      wandel.op += o
      wandel.af += a
      if (E.k[e] >= 3) wegM += l
    }
    if (!f && !gez && E.s[e] > maxSac) maxSac = E.s[e] // ferrata's (ook gezekerde stukken) tellen op hun ferrata-graad, niet op T
    const n = g.naam(e)
    if (n && !f && namen.at(-1) !== n) namen.push(n)
    for (const [, , h] of g.punten(code)) {
      if (h > hoogste) hoogste = h
      if (h < laagste) laagste = h
    }
  }
  let ferrataUren = 0
  let t = extraM / HUT_PAD_M_PER_UUR + liften.reduce((s2, l) => s2 + (l.min + LIFT_WACHT_MIN) / 60, 0)
  for (const d of delen) {
    const u = d.soort === 'f' ? uren(d.l, d.op, d.af, { tempo: p.tempo, snelheid: ferrataSnelheid(d.rang ?? 3) }) : uren(d.l, d.op, d.af, { tempo: p.tempo, snelheid: WANDEL })
    t += u
    if (d.soort === 'f') ferrataUren += u
  }
  return {
    afstand: afst,
    op,
    af,
    uren: t,
    hoogste: Number.isFinite(hoogste) ? hoogste : null,
    laagste: Number.isFinite(laagste) ? laagste : null,
    maxSac, // 0 = geen T-graad bekend op dit pad
    maxFerrata: maxFer, // rang (0–6) of null
    ferrata,
    ferrataM: fer.l,
    ferrataUren,
    liften,
    wandelM: wandel.l,
    wandelOp: wandel.op,
    wandelAf: wandel.af,
    gletsjerM,
    ladders,
    gezekerdM,
    gezekerd,
    ferrataOnbekend: ferOnbekend,
    wegM,
    ferrataLijst,
    namen: namen.slice(0, 4),
  }
}

/** De lijn van een pad als [[lon, lat, hoogte], …] (zonder dubbele knooppunten). */
export function padLijn(g, codes) {
  const uit = []
  for (const code of codes) {
    const pts = g.punten(code)
    for (let i = uit.length ? 1 : 0; i < pts.length; i++) uit.push(pts[i])
  }
  return uit
}

/** Stukken met dezelfde stijl, voor het kleuren op de kaart: [{lijn, f (rang|null|-1), sac}]. */
export function padSegmenten(g, codes) {
  const uit = []
  for (const code of codes) {
    const e = code >> 1
    const f = g.E.f[e]
    const sleutel = f ? `f${f}` : `s${g.E.s[e]}`
    const pts = g.punten(code)
    const laatste = uit.at(-1)
    if (laatste && laatste.sleutel === sleutel) {
      for (let i = 1; i < pts.length; i++) laatste.lijn.push(pts[i])
    } else {
      uit.push({ sleutel, lijn: pts.slice(), ferrata: f ? (f === F_ONBEKEND ? -1 : rangVanCode(f)) : null, sac: g.E.s[e] })
    }
  }
  return uit
}

/**
 * Hoogteprofiel: elke ~`stapM` m een punt {d (m), h (m), f (ferrata?)}, licht
 * gladgestreken. Hoogten komen uit de hoogtetegels (±10 m nauwkeurig).
 */
export function padProfiel(g, codes, stapM = 25) {
  const pts = []
  let d = 0
  for (const code of codes) {
    const f = g.E.f[code >> 1] ? 1 : 0
    const l = g.punten(code)
    for (let i = pts.length ? 1 : 0; i < l.length; i++) {
      if (pts.length) d += afstand([pts.at(-1).lon, pts.at(-1).lat], l[i])
      pts.push({ d, h: l[i][2], f, lon: l[i][0], lat: l[i][1] })
    }
  }
  if (pts.length < 2) return []
  const uit = []
  let j = 0
  for (let x = 0; x < d; x += stapM) {
    while (j < pts.length - 2 && pts[j + 1].d < x) j++
    const a = pts[j]
    const b = pts[j + 1]
    const t = b.d === a.d ? 0 : (x - a.d) / (b.d - a.d)
    uit.push({ d: x, h: a.h + (b.h - a.h) * t, f: b.f, lon: a.lon + (b.lon - a.lon) * t, lat: a.lat + (b.lat - a.lat) * t })
  }
  uit.push({ d, h: pts.at(-1).h, f: pts.at(-1).f, lon: pts.at(-1).lon, lat: pts.at(-1).lat })
  return uit.map((p, i) => ({ ...p, h: (uit[Math.max(0, i - 1)].h + p.h + uit[Math.min(uit.length - 1, i + 1)].h) / 3 }))
}

/**
 * Route tussen twee knopen, optioneel via enkele bogen ("sleep de etappe naar een ander pad").
 * `vias` = [{e}] bogen die belopen moeten worden. Geeft {codes} of null.
 */
export function routeVia(g, p, vanKnoop, naarKnoop, vias = []) {
  const kosten = kostenVoor(g, p)
  const leg = (a, b) => {
    if (a === b) return { codes: [], kosten: 0 }
    const r = dijkstra(g, kosten, [{ n: a }], { doelen: [b] })
    if (!Number.isFinite(r.dist[b])) return null
    return { codes: padNaar(g, r.prev, b), kosten: r.dist[b] }
  }
  let cur = vanKnoop
  const alles = []
  for (let i = 0; i < vias.length; i++) {
    const e = vias[i].e
    const A = g.E.a[e]
    const B = g.E.b[e]
    const volgendDoel = i + 1 < vias.length ? [g.E.a[vias[i + 1].e], g.E.b[vias[i + 1].e]] : [naarKnoop]
    const opties = []
    for (const [inn, uit, code] of [[A, B, e * 2], [B, A, e * 2 + 1]]) {
      if (kosten[code] === Infinity) continue
      const aanloop = leg(cur, inn)
      if (!aanloop) continue
      const na = volgendDoel.map((t) => leg(uit, t)?.kosten ?? Infinity)
      opties.push({ aanloop, code, uit, tot: aanloop.kosten + kosten[code] + Math.min(...na) })
    }
    if (!opties.length) return null
    opties.sort((x, y) => x.tot - y.tot)
    const k = opties[0]
    alles.push(...k.aanloop.codes, k.code)
    cur = k.uit
  }
  const slot = leg(cur, naarKnoop)
  if (!slot) return null
  alles.push(...slot.codes)
  return { codes: alles }
}

/**
 * Het moeilijkste stuk van een etappe en een wandelalternatief daarvoor.
 * - met ferrata: het stuk met de zwaarste (daarna langste) ferrata; alternatief zonder ferrata
 * - zonder: het stuk met de hoogste T-graad (≥ T3); alternatief met een T-graad lager
 * Geeft {stuk:{van,naar,codes}, alt:{codes, stats, verschil}} of null als er niets beters is.
 */
export function wandelAlternatief(g, p, codes) {
  if (!codes.length) return null
  const E = g.E
  // Aaneengesloten stukken met dezelfde "moeilijkheid" zoeken.
  const rangVan = (c) => {
    const e = c >> 1
    return E.f[e] ? 10 + (E.f[e] === F_ONBEKEND ? 3 : rangVanCode(E.f[e])) : E.s[e]
  }
  const heeftFerrata = codes.some((c) => E.f[c >> 1] > 2) // graad 0 / 0+ = gezekerd pad, geen ferrata
  let beste = null
  let start = -1
  const sluit = (eindIdx) => {
    if (start < 0) return
    const l = codes.slice(start, eindIdx).reduce((s, c) => s + E.l[c >> 1], 0)
    const mx = Math.max(...codes.slice(start, eindIdx).map(rangVan))
    if (!beste || mx > beste.mx || (mx === beste.mx && l > beste.l)) beste = { start, eind: eindIdx, mx, l }
    start = -1
  }
  const telt = heeftFerrata ? (c) => E.f[c >> 1] > 2 : (c) => E.s[c >> 1] >= 3
  codes.forEach((c, i) => {
    if (telt(c)) { if (start < 0) start = i }
    else sluit(i)
  })
  sluit(codes.length)
  if (!beste) return null
  const stukCodes = codes.slice(beste.start, beste.eind)
  const van = g.van(stukCodes[0])
  const naar = g.naar(stukCodes.at(-1))
  const alt = heeftFerrata
    ? { ...p, modus: 'wandel', maxFerrata: null }
    : { ...p, maxSac: Math.max(2, Math.max(...stukCodes.map((c) => E.s[c >> 1])) - 1) }
  const kosten = kostenVoor(g, alt)
  const r = dijkstra(g, kosten, [{ n: van }], { doelen: [naar] })
  if (!Number.isFinite(r.dist[naar])) return null
  const vervang = padNaar(g, r.prev, naar)
  if (vervang.join() === stukCodes.join()) return null
  const nieuw = [...codes.slice(0, beste.start), ...vervang, ...codes.slice(beste.eind)]
  return { stuk: { van, naar, codes: stukCodes }, alt: { codes: nieuw, vervang }, soort: heeftFerrata ? 'ferrata' : 'sac' }
}

export { boogToegestaan }
