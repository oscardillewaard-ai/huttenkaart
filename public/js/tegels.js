// Tegels van de routegraaf (formaat v2, zie docs/DATA.md) samenvoegen tot één Graaf.
// Puur rekenwerk (geen DOM, geen netwerk): draait in de browser, de worker en Node-tests.
//
// Knopen van verschillende tegels zijn dezelfde knoop als hun exacte OSM-coördinaat (gehele getallen × 1e7)
// gelijk is; zo sluit een boog over de tegelgrens aan op de buurtegel.

export const TEGEL = { lon0: 5.0, lat0: 43.5, maat: 0.25 }
export const tegelVan = (lon, lat) => [Math.floor((lon - TEGEL.lon0) / TEGEL.maat), Math.floor((lat - TEGEL.lat0) / TEGEL.maat)]
export const tegelNaam = (x, y) => `x${x}y${y}`

/** Tegelnamen die een bbox [w, s, e, n] raken. */
export function tegelsIn([w, s, e, n]) {
  const [x0, y0] = tegelVan(w, s)
  const [x1, y1] = tegelVan(e, n)
  const uit = []
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) uit.push(tegelNaam(x, y))
  return uit
}

// Exacte numerieke sleutel voor een knoop (lon 5°–17°, lat 43°–49,7° past in 53 bits); daarbuiten een tekst.
export const knoopSleutel = (x, y) => (x >= 5e7 && x < 17e7 && y >= 43e7 && y < 43e7 + 67108864 ? (x - 5e7) * 67108864 + (y - 43e7) : `${x},${y}`)

const KOLOMMEN = ['a', 'b', 'l', 'op', 'af', 'k', 's', 'f', 'fa', 'fr', 'gl', 'ld', 'n']

/**
 * @param {object[]} tegels  geparste tegelbestanden
 * @returns {object} invoer voor `new Graaf(...)`: getypte arrays, knoopsleutels en tegelgrenzen per boog
 */
export function voegTegelsSamen(tegels) {
  const sleutel = new Map()
  const nx = []
  const ny = []
  const ne = []
  const namen = ['']
  const naamIdx = new Map([['', 0]])
  let m = 0
  let g = 0
  for (const t of tegels) { m += t.edges.a.length; g += t.edges.gx.length }
  const E = {}
  for (const k of KOLOMMEN) E[k] = k === 'a' || k === 'b' || k === 'l' || k === 'n' || k === 'fr' ? new Int32Array(m) : new Int16Array(m)
  E.gs = new Int32Array(m + 1)
  const gx = new Float64Array(g)
  const gy = new Float64Array(g)
  const ge = new Int16Array(g)
  let eOff = 0
  let gOff = 0
  const tegelVanBoog = []
  for (const t of tegels) {
    // knopen
    const lokaal = new Int32Array(t.nodes.e.length)
    let x = 0
    let y = 0
    for (let i = 0; i < lokaal.length; i++) {
      x += t.nodes.dx[i]
      y += t.nodes.dy[i]
      const k = knoopSleutel(x, y)
      let idx = sleutel.get(k)
      if (idx === undefined) {
        idx = nx.length
        sleutel.set(k, idx)
        nx.push(x / 1e7)
        ny.push(y / 1e7)
        ne.push(t.nodes.e[i])
      }
      lokaal[i] = idx
    }
    // namen
    const naamMap = t.namen.map((n) => {
      let i = naamIdx.get(n)
      if (i === undefined) { i = namen.length; naamIdx.set(n, i); namen.push(n) }
      return i
    })
    // bogen
    const T = t.edges
    const n = T.a.length
    for (let e = 0; e < n; e++) {
      const d = eOff + e
      E.a[d] = lokaal[T.a[e]]
      E.b[d] = lokaal[T.b[e]]
      E.l[d] = T.l[e]
      E.op[d] = T.op[e]
      E.af[d] = T.af[e]
      E.k[d] = T.k[e]
      E.s[d] = T.s[e]
      E.f[d] = T.f[e]
      E.fa[d] = T.fa?.[e] ?? 0
      E.fr[d] = T.fr?.[e] ?? 0
      E.gl[d] = T.gl?.[e] ?? 0
      E.ld[d] = T.ld?.[e] ?? 0
      E.n[d] = naamMap[T.n[e]]
      E.gs[d] = gOff + T.gs[e]
    }
    let px = 0
    let py = 0
    for (let i = 0; i < T.gx.length; i++) {
      px += T.gx[i]
      py += T.gy[i]
      gx[gOff + i] = px / 1e5
      gy[gOff + i] = py / 1e5
      ge[gOff + i] = T.ge[i]
    }
    tegelVanBoog.push([eOff, eOff + n, t.tegel])
    eOff += n
    gOff += T.gx.length
  }
  E.gs[m] = gOff
  return {
    v: 2,
    nx: Float64Array.from(nx),
    ny: Float64Array.from(ny),
    ne: Int16Array.from(ne),
    E,
    gx, gy, ge,
    namen,
    tegels: tegelVanBoog,
    sleutel,
  }
}

/** Knoop-index bij een exacte coördinaat (gehele getallen × 1e7), of -1. */
export function knoopBij(samen, x, y) {
  return samen.sleutel.get(knoopSleutel(x, y)) ?? -1
}
