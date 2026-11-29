// Hoogtedata: "Terrarium"-tegels van de Mapzen/AWS Terrain Tiles (open data op
// de AWS Open Data-sprint; samengesteld uit o.a. SRTM, EU-DEM en nationale
// modellen; bron vermelden: zie RESEARCH.md). Zoom 13 geeft ~13 m per pixel op
// 47° N. Hoogte = (R·256 + G + B/256) − 32768 m.
import { PNG } from 'pngjs'
import { haalBytes } from './bronnen.mjs'

const Z = 13
const URL = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`

const tegelX = (lon, z = Z) => ((lon + 180) / 360) * 2 ** z
const tegelY = (lat, z = Z) => {
  const r = (lat * Math.PI) / 180
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z
}

export class Dem {
  constructor() {
    this.tegels = new Map()
  }

  async laad(bbox) {
    const [w, s, e, n] = bbox
    const x0 = Math.floor(tegelX(w)) - 1
    const x1 = Math.floor(tegelX(e)) + 1
    const y0 = Math.floor(tegelY(n)) - 1
    const y1 = Math.floor(tegelY(s)) + 1
    const todo = []
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) todo.push([x, y])
    let i = 0
    const werk = async () => {
      while (i < todo.length) {
        const [x, y] = todo[i++]
        const buf = await haalBytes(`dem/${Z}_${x}_${y}.png`, URL(Z, x, y))
        const png = PNG.sync.read(buf)
        const h = new Float32Array(png.width * png.height)
        for (let p = 0; p < h.length; p++) h[p] = png.data[p * 4] * 256 + png.data[p * 4 + 1] + png.data[p * 4 + 2] / 256 - 32768
        this.tegels.set(`${x},${y}`, { h, w: png.width })
      }
    }
    await Promise.all(Array.from({ length: 6 }, werk))
    return todo.length
  }

  /** Bilineair gemiddelde hoogte (m) op een punt; null buiten de geladen tegels. */
  hoogte(lon, lat) {
    const fx = tegelX(lon)
    const fy = tegelY(lat)
    const tx = Math.floor(fx)
    const ty = Math.floor(fy)
    const t = this.tegels.get(`${tx},${ty}`)
    if (!t) return null
    const px = (fx - tx) * t.w - 0.5
    const py = (fy - ty) * t.w - 0.5
    const x0 = Math.floor(px)
    const y0 = Math.floor(py)
    const dx = px - x0
    const dy = py - y0
    const g = (x, y) => {
      if (x < 0 || y < 0 || x >= t.w || y >= t.w) {
        // buurtegel: eenvoudig de dichtstbijzijnde pixel binnen deze tegel nemen
        x = Math.min(t.w - 1, Math.max(0, x))
        y = Math.min(t.w - 1, Math.max(0, y))
      }
      return t.h[y * t.w + x]
    }
    return g(x0, y0) * (1 - dx) * (1 - dy) + g(x0 + 1, y0) * dx * (1 - dy) + g(x0, y0 + 1) * (1 - dx) * dy + g(x0 + 1, y0 + 1) * dx * dy
  }
}

/**
 * Omhoog en omlaag langs een lijn [[lon, lat], …] in hele meters. We nemen
 * elke ~20 m een hoogte (de tegel is zelf ~13 m), maken glad over 3 punten en
 * tellen alleen stappen op boven een drempel van 3 m, zodat ruis in de tegels
 * geen "gratis" hoogtemeters oplevert.
 */
export function omhoogOmlaag(dem, lijn, afstandFn, stap = 20, drempel = 3) {
  const reeks = []
  for (let i = 0; i < lijn.length; i++) {
    if (i === 0) {
      reeks.push(dem.hoogte(lijn[0][0], lijn[0][1]))
      continue
    }
    const a = lijn[i - 1]
    const b = lijn[i]
    const d = afstandFn(a, b)
    const n = Math.max(1, Math.round(d / stap))
    for (let k = 1; k <= n; k++) reeks.push(dem.hoogte(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n))
  }
  const v = reeks.map((h, i) => {
    const a = reeks[i - 1] ?? h
    const c = reeks[i + 1] ?? h
    return (a + h + c) / 3
  })
  let op = 0
  let af = 0
  let ankert = v[0]
  for (const h of v) {
    if (h - ankert >= drempel) { op += h - ankert; ankert = h }
    else if (ankert - h >= drempel) { af += ankert - h; ankert = h }
  }
  return [Math.round(op), Math.round(af)]
}
