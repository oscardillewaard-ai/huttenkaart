// Loopbare OSM-wegen van één tegel (plus marge) → samengetrokken routegraaf (formaat v2, zie docs/DATA.md).
//
// Topologie komt uit de OSM-knoop-id's (exact, geen afronding). Een knoop is een kruising, een uiteinde of een
// gesnapt punt (hut, parkeerplaats, halte …). Elke boog hoort bij precies één tegel: die waarin het middelste
// punt van zijn lijn ligt. Knopen worden in de browser over tegels heen samengevoegd op hun exacte OSM-
// coördinaat (gehele getallen × 1e7), dus een boog die over de tegelgrens loopt sluit aan op de buurtegel.
import { afstand, Raster, vereenvoudig } from '../../public/js/geo.js'
import { codeFerrata, ferrataRang, sacCode } from '../../public/js/graad.js'
import { omhoogOmlaag } from './dem.mjs'

export const KLASSE = { pad: 0, track: 1, trap: 2, weg: 3, drukWeg: 4, fiets: 5, ladder: 6 }
const HIGHWAY_KLASSE = {
  path: 0, footway: 0, pedestrian: 0, bridleway: 0, via_ferrata: 0,
  track: 1, steps: 2, ladder: 6,
  living_street: 3, service: 3, unclassified: 3, residential: 3, tertiary: 3,
  secondary: 4, primary: 4,
  cycleway: 5,
}

export function looptJa(t) {
  if (t.foot === 'no') return false
  if (t.highway === 'cycleway' && t.foot !== 'yes' && t.foot !== 'designated') return false
  if ((t.access === 'no' || t.access === 'private') && !['yes', 'designated', 'permissive'].includes(t.foot)) return false
  if (t.service && /^(driveway|parking_aisle|drive-through|emergency_access)$/.test(t.service)) return false
  if (t.footway && /^(sidewalk|crossing)$/.test(t.footway)) return false
  return t.highway in HIGHWAY_KLASSE
}

export const isFerrataWeg = (t) => t.highway === 'via_ferrata' || t.via_ferrata_scale !== undefined

/**
 * Eenrichting voor wandelaars: 1 = alleen in de richting van de way, -1 = alleen tegen de richting in, 0 = beide.
 * `oneway:foot` gaat altijd voor. Gewone `oneway` geldt alleen op paden, trappen, ladders en ferrata's: op wegen en
 * tracks gaat die over auto's, niet over voetgangers. (Veel klettersteigen zijn alleen omhoog toegestaan.)
 */
export function eenrichting(t) {
  const waarde = t['oneway:foot'] ?? (['path', 'footway', 'steps', 'via_ferrata', 'ladder', 'bridleway', 'pedestrian'].includes(t.highway) || t.via_ferrata_scale !== undefined ? t.oneway : undefined)
  if (waarde == null) return 0
  if (/^(yes|true|1)$/i.test(waarde)) return 1
  if (waarde === '-1' || /^reverse$/i.test(waarde)) return -1
  return 0
}

class UnionFind {
  constructor() { this.ouder = new Map() }
  vind(a) {
    let r = a
    while (this.ouder.get(r) !== r) r = this.ouder.get(r)
    while (this.ouder.get(a) !== r) { const n = this.ouder.get(a); this.ouder.set(a, r); a = n }
    return r
  }
  voegToe(a) { if (!this.ouder.has(a)) this.ouder.set(a, a) }
  verbind(a, b) {
    this.voegToe(a); this.voegToe(b)
    const ra = this.vind(a); const rb = this.vind(b)
    if (ra !== rb) this.ouder.set(ra, rb)
  }
}

/** Gletsjervlakken met bbox, om snel te toetsen of een punt op een gletsjer ligt. */
export class Gletsjers {
  constructor(lijst) {
    this.ringen = []
    for (const g of lijst) for (const r of g.ringen) {
      let w = 180, s = 90, e = -180, n = -90
      for (const [x, y] of r) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y }
      this.ringen.push({ r, b: [w, s, e, n] })
    }
  }
  bevat(lon, lat) {
    for (const { r, b } of this.ringen) {
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue
      let binnen = false
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, yi] = r[i]
        const [xj, yj] = r[j]
        if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) binnen = !binnen
      }
      if (binnen) return true
    }
    return false
  }
  /** Meters van een lijn die op een gletsjer liggen (steekproef elke ~25 m). */
  meters(pts) {
    if (!this.ringen.length) return 0
    let m = 0
    for (let i = 1; i < pts.length; i++) {
      const d = afstand(pts[i - 1], pts[i])
      const n = Math.max(1, Math.round(d / 25))
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n
        if (this.bevat(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t)) m += d / n
      }
    }
    return Math.round(m)
  }
}

/**
 * @param {object} inv
 * @param {object[]} inv.wegen        regels uit wegen/x..y...ndjson: {id, t, x[], y[], nd[]}
 * @param {number[]} inv.bbox          kern van de tegel [w, s, e, n]
 * @param {import('./dem.mjs').Dem} inv.dem
 * @param {{id:string, lon:number, lat:number, straal?:number, vermijd?:string[]}[]} inv.snapPunten (alleen in de kern)
 * @param {Gletsjers} inv.gletsjers
 * @param {Map<number,{i:number, rang:number|null, afgeleid:number|null}>} inv.ferrataVanWeg  OSM-way-id → ferrata
 */
export function bouwTegel({ wegen: ruw, bbox, dem, snapPunten = [], gletsjers, ferrataVanWeg = new Map(), vasteKnopen = null, alleenSnap = false }) {
  const [W, S, E, N] = bbox
  const inKern = (p) => p[0] >= W && p[0] < E && p[1] >= S && p[1] < N

  // 1. Wegen voorbereiden (een way kan in de NDJSON meer dan eens staan niet: per tegel uniek)
  const wegen = []
  const gezien = new Set()
  for (const r of ruw) {
    if (gezien.has(r.id)) continue
    gezien.add(r.id)
    const t = r.t
    if (!looptJa(t)) continue
    const pts = r.x.map((x, i) => [x / 1e7, r.y[i] / 1e7])
    const fer = isFerrataWeg(t)
    const fv = fer ? ferrataVanWeg.get(r.id) : null
    const rang = fv ? fv.rang : fer ? ferrataRang(t.via_ferrata_scale) : null
    wegen.push({
      id: r.id, tags: t, pts, keys: r.nd, xi: r.x, yi: r.y,
      k: HIGHWAY_KLASSE[t.highway],
      sac: sacCode(t.sac_scale),
      f: fer ? codeFerrata(rang) : 0,
      fa: fv?.afgeleid != null ? codeFerrata(fv.afgeleid) : 0, // graad van de rest van deze ferrata, alleen voor opt-in
      fr: fv ? fv.i + 1 : 0,
      ld: t.highway === 'ladder' || t.ladder === 'yes' ? 1 : 0,
      ow: eenrichting(t),
    })
  }

  // 2. Gebruik per knoop en samenhang
  const gebruik = new Map()
  const uf = new UnionFind()
  for (const w of wegen) {
    for (let i = 0; i < w.keys.length; i++) {
      const k = w.keys[i]
      gebruik.set(k, (gebruik.get(k) || 0) + 1)
      uf.voegToe(k)
      if (i > 0) uf.verbind(w.keys[i - 1], k)
    }
  }
  const compLengte = new Map()
  for (const w of wegen) {
    const r = uf.vind(w.keys[0])
    let l = 0
    for (let i = 1; i < w.pts.length; i++) l += afstand(w.pts[i - 1], w.pts[i])
    compLengte.set(r, (compLengte.get(r) || 0) + l)
  }
  const grootste = Math.max(1, ...compLengte.values())

  // 3. Snappen: dichtstbijzijnde bruikbare wegpunt per punt
  const raster = new Raster(0.004)
  for (const w of wegen) for (let i = 0; i < w.pts.length; i++) raster.voegToe(w.pts[i][0], w.pts[i][1], { w, i })
  const snap = new Map()
  const vastKeys = new Set()
  for (const p of snapPunten) {
    const straalM = p.straal ?? 250
    let beste = null
    for (const { w, i } of raster.dichtbij(p.lon, p.lat, (straalM / 111000) * 1.6)) {
      const d = afstand([p.lon, p.lat], w.pts[i])
      if (d > straalM) continue
      let score = d
      if (w.f) score += 150 // een hut hoort bij een pad, niet bij de klim langs de rotswand
      if (w.ld) score += 150
      if (w.k === 4) score += 60
      if (w.k === 5) score += 40
      if (p.vermijd?.includes('weg') && w.k >= 3 && w.k <= 5) score += 120
      if (p.voorkeur === 'weg' && w.k >= 3 && w.k <= 4) score -= 40
      const comp = compLengte.get(uf.vind(w.keys[i])) || 0
      if (comp < grootste * 0.05) score += comp < 3000 ? 600 : 250
      if (!beste || score < beste.score) beste = { score, d, key: w.keys[i], x: w.xi[i], y: w.yi[i] }
    }
    if (beste) {
      snap.set(p.id, { x: beste.x, y: beste.y, d: Math.round(beste.d), knoop: beste.key })
      vastKeys.add(beste.key)
    }
  }

  if (alleenSnap) return { snap }
  // Knip-punten van punten uit ándere tegels (fase 1 van tegels.mjs) ook hier: zo knipt elke tegel een pad op
  // dezelfde plekken en ontstaan er langs tegelgrenzen geen dubbele, verschillend geknipte bogen.
  if (vasteKnopen) for (const w of wegen) for (const k of w.keys) if (vasteKnopen.has(k)) vastKeys.add(k)

  // 4. Bogen maken: knippen bij kruisingen, uiteinden en gesnapte punten; alleen bogen van deze tegel houden
  const boogjes = []
  for (const w of wegen) {
    let start = 0
    for (let i = 1; i < w.pts.length; i++) {
      const eind = i === w.pts.length - 1
      if (!eind && gebruik.get(w.keys[i]) < 2 && !vastKeys.has(w.keys[i])) continue
      if (w.keys[start] !== w.keys[i]) {
        const mid = w.pts[(start + i) >> 1]
        const midden = i - start === 1 ? [(w.pts[start][0] + w.pts[i][0]) / 2, (w.pts[start][1] + w.pts[i][1]) / 2] : mid
        if (inKern(midden)) boogjes.push({ w, s: start, e: i })
      }
      start = i
    }
  }

  // 5. Kleine losse eilandjes zonder gesnapt punt weghalen (alleen als ze helemaal binnen de kern liggen;
  //    aan de rand kan een "eilandje" gewoon doorlopen in de buurtegel).
  const eiland = new Map()
  for (const b of boogjes) {
    const r = uf.vind(b.w.keys[b.s])
    const x = eiland.get(r) ?? { l: 0, rand: false }
    eiland.set(r, x)
    for (let i = b.s + 1; i <= b.e; i++) x.l += afstand(b.w.pts[i - 1], b.w.pts[i])
  }
  for (const w of wegen) {
    const x = eiland.get(uf.vind(w.keys[0]))
    if (x && !x.rand && w.pts.some((p) => !inKern(p))) x.rand = true
  }
  const snapComp = new Set([...vastKeys].map((k) => uf.vind(k)))

  // 6. Uitvoer (snap zonder de interne knoop-id)
  for (const [k, v] of snap) snap.set(k, { x: v.x, y: v.y, d: v.d })
  const knoopIdx = new Map()
  const nodes = { x: [], y: [], e: [] }
  const knoop = (w, i) => {
    const key = w.keys[i]
    let idx = knoopIdx.get(key)
    if (idx === undefined) {
      idx = nodes.x.length
      knoopIdx.set(key, idx)
      nodes.x.push(w.xi[i])
      nodes.y.push(w.yi[i])
      nodes.e.push(Math.round(dem.hoogte(w.pts[i][0], w.pts[i][1]) ?? 0))
    }
    return idx
  }
  const namen = ['']
  const naamIdx = new Map([['', 0]])
  const kol = { a: [], b: [], l: [], op: [], af: [], k: [], s: [], f: [], fa: [], fr: [], gl: [], ld: [], ow: [], n: [], gs: [0], gx: [], gy: [], ge: [] }
  let vx = 0
  let vy = 0
  let weg = 0
  for (const b of boogjes) {
    const r = uf.vind(b.w.keys[b.s])
    const x = eiland.get(r)
    if (x.l < 800 && !x.rand && !snapComp.has(r)) { weg++; continue }
    const pts = b.w.pts.slice(b.s, b.e + 1)
    let l = 0
    for (let i = 1; i < pts.length; i++) l += afstand(pts[i - 1], pts[i])
    const a = knoop(b.w, b.s)
    const c = knoop(b.w, b.e)
    const [op, af] = omhoogOmlaag(dem, pts, afstand)
    const naam = (b.w.tags.name || b.w.tags.ref || '').slice(0, 60)
    if (!naamIdx.has(naam)) { naamIdx.set(naam, namen.length); namen.push(naam) }
    kol.a.push(a)
    kol.b.push(c)
    kol.l.push(Math.round(l))
    kol.op.push(op)
    kol.af.push(af)
    kol.k.push(b.w.k)
    kol.s.push(b.w.sac)
    kol.f.push(b.w.f)
    kol.fa.push(b.w.fa)
    kol.fr.push(b.w.fr)
    kol.gl.push(gletsjers ? gletsjers.meters(pts) : 0)
    kol.ld.push(b.w.ld)
    kol.ow.push(b.w.ow) // boog loopt in de richting van de way (a = eerder punt)
    kol.n.push(naamIdx.get(naam))
    // tussenpunten: vereenvoudigd (3 m), met hoogte op elk punt; stappen ×1e5 ten opzichte van het vorige punt
    for (const p of vereenvoudig(pts, 3).slice(1, -1)) {
      const px = Math.round(p[0] * 1e5)
      const py = Math.round(p[1] * 1e5)
      kol.gx.push(px - vx)
      kol.gy.push(py - vy)
      vx = px
      vy = py
      kol.ge.push(Math.round(dem.hoogte(p[0], p[1]) ?? 0))
    }
    kol.gs.push(kol.gx.length)
  }

  // Knoopcoördinaten als stappen (kleiner bestand); de browser telt ze weer op.
  const dx = nodes.x.map((v, i) => (i ? v - nodes.x[i - 1] : v))
  const dy = nodes.y.map((v, i) => (i ? v - nodes.y[i - 1] : v))
  return {
    graaf: { nodes: { dx, dy, e: nodes.e }, edges: kol, namen },
    snap,
    stats: { wegen: wegen.length, knopen: nodes.x.length, bogen: kol.a.length, eilandjesWeg: weg, gesnapt: snap.size, van: snapPunten.length },
  }
}
