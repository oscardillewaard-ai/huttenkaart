// OSM-wegen → samengetrokken routegraaf met graden en hoogtes.
//
// Een knoop is een kruising, een uiteinde of een gesnapt punt (hut, parkeerplaats,
// halte …). Een lijn zonder kruising tussen twee knopen wordt één boog met:
//   lengte (m), omhoog/omlaag (hm, uit de hoogtetegels), klasse, sac_scale (T1–T6),
//   via-ferrata-graad en een eventuele naam. Zie docs/DATA.md voor het formaat.
import { afstand, Raster, vereenvoudig } from '../../public/js/geo.js'
import { codeFerrata, ferrataRang, sacCode, F_ONBEKEND } from '../../public/js/graad.js'
import { omhoogOmlaag } from './dem.mjs'

// Klassen in de graaf (kolom `k`).
export const KLASSE = { pad: 0, track: 1, trap: 2, weg: 3, drukWeg: 4, fiets: 5 }
const HIGHWAY_KLASSE = {
  path: 0, footway: 0, pedestrian: 0, bridleway: 0, via_ferrata: 0,
  track: 1, steps: 2,
  living_street: 3, service: 3, unclassified: 3, residential: 3, tertiary: 3,
  secondary: 4, primary: 4,
  cycleway: 5,
}

const sleutelVan = (p) => `${p[0]},${p[1]}`

function looptJa(t) {
  if (t.foot === 'no') return false
  if (t.highway === 'cycleway' && t.foot !== 'yes' && t.foot !== 'designated') return false
  if ((t.access === 'no' || t.access === 'private') && !['yes', 'designated', 'permissive'].includes(t.foot)) return false
  return t.highway in HIGHWAY_KLASSE
}

/** Zoekt voor een ferrata zonder graad de graad van een buur met dezelfde naam. */
function vulOnbekendeGraden(wegen) {
  const perNaam = new Map()
  for (const w of wegen) {
    if (!w.f) continue
    const naam = (w.tags.name || '') + '|' + (w.tags.ref || '')
    if (naam === '|') continue
    const lijst = perNaam.get(naam) ?? { max: null, wegen: [] }
    perNaam.set(naam, lijst)
    lijst.wegen.push(w)
    const r = ferrataRang(w.tags.via_ferrata_scale)
    if (r != null && (lijst.max == null || r > lijst.max)) lijst.max = r
  }
  let afgeleid = 0
  for (const { max, wegen: lijst } of perNaam.values()) {
    if (max == null) continue
    for (const w of lijst) {
      if (w.f === F_ONBEKEND) {
        w.f = codeFerrata(max)
        w.afgeleid = 1
        afgeleid++
      }
    }
  }
  return afgeleid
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

/**
 * @param {object} inv
 * @param {object[]} inv.elementen Overpass-ways met `geometry` en `tags`
 * @param {import('./dem.mjs').Dem} inv.dem
 * @param {{id:string, lon:number, lat:number, straal?:number, vermijd?:string[]}[]} inv.snapPunten
 */
export function bouwGraaf({ elementen, dem, snapPunten }) {
  // 1. Wegen voorbereiden
  const wegen = []
  for (const e of elementen) {
    if (e.type !== 'way' || !e.geometry || e.geometry.length < 2) continue
    const t = e.tags || {}
    if (!looptJa(t)) continue
    const isFerrata = t.highway === 'via_ferrata' || t.via_ferrata_scale !== undefined
    const rang = isFerrata ? ferrataRang(t.via_ferrata_scale) : null
    const pts = e.geometry.map((g) => [g.lon, g.lat])
    wegen.push({
      id: e.id,
      tags: t,
      pts,
      keys: pts.map(sleutelVan),
      k: HIGHWAY_KLASSE[t.highway],
      sac: sacCode(t.sac_scale),
      f: isFerrata ? codeFerrata(rang) : 0,
      afgeleid: 0,
    })
  }
  const afgeleid = vulOnbekendeGraden(wegen)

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
  const grootste = Math.max(...compLengte.values())

  // 3. Snappen: dichtstbijzijnde bruikbare wegpunt per punt
  const raster = new Raster(0.004)
  for (const w of wegen) {
    for (let i = 0; i < w.pts.length; i++) raster.voegToe(w.pts[i][0], w.pts[i][1], { w, i })
  }
  const snap = new Map()
  const vastKeys = new Set()
  for (const p of snapPunten) {
    const straalM = p.straal ?? 250
    const graden = straalM / 111000 * 1.6
    let beste = null
    for (const { w, i } of raster.dichtbij(p.lon, p.lat, graden)) {
      const d = afstand([p.lon, p.lat], w.pts[i])
      if (d > straalM) continue
      let score = d
      if (w.f) score += 150 // een hut hoort bij een pad, niet bij de klim langs de rotswand
      if (w.k >= 4) score += 60
      if (w.k === 5) score += 40
      if (p.vermijd?.includes('weg') && w.k >= 3) score += 120
      const comp = compLengte.get(uf.vind(w.keys[i])) || 0
      if (comp < grootste * 0.1) score += comp < 3000 ? 600 : 250
      if (!beste || score < beste.score) beste = { score, d, key: w.keys[i] }
    }
    if (beste) {
      snap.set(p.id, { key: beste.key, d: Math.round(beste.d) })
      vastKeys.add(beste.key)
    }
  }

  // 4. Bogen maken: knippen bij kruisingen, uiteinden en gesnapte punten
  const boogjes = []
  for (const w of wegen) {
    let start = 0
    for (let i = 1; i < w.pts.length; i++) {
      const eind = i === w.pts.length - 1
      if (!eind && gebruik.get(w.keys[i]) < 2 && !vastKeys.has(w.keys[i])) continue
      if (w.keys[start] !== w.keys[i]) {
        boogjes.push({ w, van: w.keys[start], naar: w.keys[i], pts: w.pts.slice(start, i + 1) })
      }
      start = i
    }
  }

  // 5. Kleine losse eilandjes zonder gesnapt punt weghalen
  const eilandLengte = new Map()
  const lengtes = boogjes.map((b) => {
    let l = 0
    for (let i = 1; i < b.pts.length; i++) l += afstand(b.pts[i - 1], b.pts[i])
    return l
  })
  boogjes.forEach((b, i) => {
    const r = uf.vind(b.van)
    eilandLengte.set(r, (eilandLengte.get(r) || 0) + lengtes[i])
  })
  const eilandMetSnap = new Set([...vastKeys].map((k) => uf.vind(k)))
  const bewaard = []
  boogjes.forEach((b, i) => {
    const r = uf.vind(b.van)
    if (eilandLengte.get(r) < 1000 && !eilandMetSnap.has(r)) return
    bewaard.push({ ...b, lengte: lengtes[i] })
  })

  // 6. Knopen nummeren
  const knoopIdx = new Map()
  const knopen = []
  const knoop = (key, pt) => {
    let i = knoopIdx.get(key)
    if (i === undefined) {
      i = knopen.length
      knoopIdx.set(key, i)
      knopen.push(pt)
    }
    return i
  }

  const namen = ['']
  const naamIdx = new Map([['', 0]])
  const kol = { a: [], b: [], l: [], op: [], af: [], k: [], s: [], f: [], fi: [], n: [], gs: [0], gx: [], gy: [], ge: [] }
  let vorigX = 0
  let vorigY = 0
  for (const b of bewaard) {
    const a = knoop(b.van, b.pts[0])
    const c = knoop(b.naar, b.pts.at(-1))
    const [op, af] = omhoogOmlaag(dem, b.pts, afstand)
    const naam = (b.w.tags.name || b.w.tags.ref || '').slice(0, 60)
    if (!naamIdx.has(naam)) { naamIdx.set(naam, namen.length); namen.push(naam) }
    kol.a.push(a)
    kol.b.push(c)
    kol.l.push(Math.round(b.lengte))
    kol.op.push(op)
    kol.af.push(af)
    kol.k.push(b.w.k)
    kol.s.push(b.w.sac)
    kol.f.push(b.w.f)
    kol.fi.push(b.w.afgeleid)
    kol.n.push(naamIdx.get(naam))
    // tussenpunten: vereenvoudigd (2,5 m), met een hoogte op elk punt
    const binnen = vereenvoudig(b.pts, 2.5).slice(1, -1)
    for (const p of binnen) {
      const x = Math.round(p[0] * 1e5)
      const y = Math.round(p[1] * 1e5)
      kol.gx.push(x - vorigX)
      kol.gy.push(y - vorigY)
      vorigX = x
      vorigY = y
      kol.ge.push(Math.round(dem.hoogte(p[0], p[1]) ?? 0))
    }
    kol.gs.push(kol.gx.length)
  }

  const nodes = { x: [], y: [], e: [] }
  for (const p of knopen) {
    nodes.x.push(Math.round(p[0] * 1e5))
    nodes.y.push(Math.round(p[1] * 1e5))
    nodes.e.push(Math.round(dem.hoogte(p[0], p[1]) ?? 0))
  }

  const snapUit = new Map()
  for (const [id, s] of snap) {
    const idx = knoopIdx.get(s.key)
    if (idx !== undefined) snapUit.set(id, { n: idx, d: s.d })
  }

  return {
    graaf: { nodes, edges: kol, namen },
    snap: snapUit,
    stats: { wegen: wegen.length, knopen: knopen.length, bogen: bewaard.length, afgeleideGraden: afgeleid, gesnapt: snapUit.size, van: snapPunten.length },
  }
}
