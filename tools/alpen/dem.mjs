// Hoogtedata: "Terrarium"-tegels van de AWS Terrain Tiles (open data; samengesteld uit o.a. SRTM, EU-DEM en
// nationale modellen). Zoom 13 geeft ~13 m per pixel op 47° N. Hoogte = (R·256 + G + B/256) − 32768 m.
//
// Afwijking van het onderzoek (Copernicus GLO-30): Terrarium was al in gebruik, heeft geen GeoTIFF-lezer nodig en
// bleek nauwkeurig genoeg (mediaan |DEM − OSM-hoogte| bij hutten 4–10 m, zie AUDIT.md). Het is ook een
// oppervlaktemodel met ruis; daarom middelen we en tellen we pas hoogteverschil boven een drempel (omhoogOmlaag).
//
// Tegels worden in tmp/bron/dem/ bewaard (in Actions: in de cache) en in het geheugen met een LRU-plafond,
// zodat de hele Alpen tegel voor tegel kunnen.
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { PNG } from 'pngjs'
import { ROOT, UA, slaap } from './gemeen.mjs'

const URL = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`
const CACHE = process.env.DEM_CACHE || join(ROOT, 'tmp/bron/dem')

const tegelX = (lon, z) => ((lon + 180) / 360) * 2 ** z
const tegelY = (lat, z) => {
  const r = (lat * Math.PI) / 180
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z
}

async function haalPng(Z, x, y, opnieuw = false) {
  const pad = join(CACHE, `${Z}_${x}_${y}.png`)
  if (opnieuw) await rm(pad, { force: true })
  else {
    try {
      return await readFile(pad)
    } catch { /* nog niet in de cache */ }
  }
  for (let poging = 1; poging <= 5; poging++) {
    try {
      const res = await fetch(URL(Z, x, y), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60_000) })
      if (res.ok) {
        const b = Buffer.from(await res.arrayBuffer())
        await mkdir(dirname(pad), { recursive: true })
        // Eerst naar een tijdelijk bestand en dan hernoemen: parallelle werkers zien nooit een half bestand.
        const tmp = `${pad}.${process.pid}.tmp`
        await writeFile(tmp, b)
        await rename(tmp, pad)
        return b
      }
      if (res.status === 404) return null
    } catch { /* netwerkfout: opnieuw */ }
    await slaap(1500 * poging)
  }
  throw new Error(`hoogtetegel ${Z}/${x}/${y} niet op te halen`)
}

export class Dem {
  constructor({ max = 900, z = 13 } = {}) {
    this.z = z
    this.tegels = new Map() // LRU: volgorde van Map = volgorde van gebruik
    this.max = max
  }

  async laad(bbox) {
    const [w, s, e, n] = bbox
    const todo = []
    const Z = this.z
    for (let x = Math.floor(tegelX(w, Z)) - 1; x <= Math.floor(tegelX(e, Z)) + 1; x++) {
      for (let y = Math.floor(tegelY(n, Z)) - 1; y <= Math.floor(tegelY(s, Z)) + 1; y++) {
        const k = `${x},${y}`
        const t = this.tegels.get(k)
        if (t) { this.tegels.delete(k); this.tegels.set(k, t) } else todo.push([x, y])
      }
    }
    let i = 0
    const werk = async () => {
      while (i < todo.length) {
        const [x, y] = todo[i++]
        let buf = await haalPng(Z, x, y)
        if (!buf) continue
        let png
        try {
          png = PNG.sync.read(buf)
        } catch {
          buf = await haalPng(Z, x, y, true) // kapot in de cache: opnieuw ophalen
          if (!buf) continue
          png = PNG.sync.read(buf)
        }
        const h = new Float32Array(png.width * png.height)
        for (let p = 0; p < h.length; p++) h[p] = png.data[p * 4] * 256 + png.data[p * 4 + 1] + png.data[p * 4 + 2] / 256 - 32768
        this.tegels.set(`${x},${y}`, { h, w: png.width })
      }
    }
    await Promise.all(Array.from({ length: 8 }, werk))
    while (this.tegels.size > this.max) this.tegels.delete(this.tegels.keys().next().value)
    return todo.length
  }

  /** Bilineair gemiddelde hoogte (m) op een punt; null buiten de geladen tegels. */
  hoogte(lon, lat) {
    const fx = tegelX(lon, this.z)
    const fy = tegelY(lat, this.z)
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
    const g = (x, y) => t.h[Math.min(t.w - 1, Math.max(0, y)) * t.w + Math.min(t.w - 1, Math.max(0, x))]
    return g(x0, y0) * (1 - dx) * (1 - dy) + g(x0 + 1, y0) * dx * (1 - dy) + g(x0, y0 + 1) * (1 - dx) * dy + g(x0 + 1, y0 + 1) * dx * dy
  }
}

/**
 * Omhoog en omlaag langs een lijn [[lon, lat], …] in hele meters. Elke ~20 m een hoogte (de tegel is ~13 m), een
 * voortschrijdend gemiddelde over 7 punten (~140 m) en pas tellen boven een drempel van 5 m, zodat ruis (ook
 * boomkruinen in het oppervlaktemodel) geen "gratis" hoogtemeters geeft. Afgesteld tegen gepubliceerde etappes
 * (tools/valideer/, docs/VALIDATIE.md): gemiddelde afwijking 23 % → 16 %, scheefheid +19 % → +5 %.
 * Punten zonder hoogte (buiten de tegels) worden overgeslagen in plaats van NaN te geven.
 */
export function omhoogOmlaag(dem, lijn, afstandFn, stap = 20, drempel = 5, venster = 7) {
  const reeks = []
  const neem = (lon, lat) => {
    const h = dem.hoogte(lon, lat)
    if (h != null && Number.isFinite(h)) reeks.push(h)
  }
  neem(lijn[0][0], lijn[0][1])
  for (let i = 1; i < lijn.length; i++) {
    const a = lijn[i - 1]
    const b = lijn[i]
    const n = Math.max(1, Math.round(afstandFn(a, b) / stap))
    for (let k = 1; k <= n; k++) neem(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)
  }
  if (reeks.length < 2) return [0, 0]
  const half = Math.floor(venster / 2)
  const v = reeks.map((_, i) => {
    let som = 0
    let n = 0
    for (let j = Math.max(0, i - half); j <= Math.min(reeks.length - 1, i + half); j++) { som += reeks[j]; n++ }
    return som / n
  })
  // Het eerste en laatste punt blijven de echte hoogte, zodat het netto verschil (eind − begin) klopt
  v[0] = reeks[0]
  v[v.length - 1] = reeks.at(-1)
  let op = 0
  let af = 0
  let anker = v[0]
  for (const h of v) {
    if (h - anker >= drempel) { op += h - anker; anker = h }
    else if (anker - h >= drempel) { af += anker - h; anker = h }
  }
  // Rest boven/onder het laatste anker meenemen (anders verdwijnen korte bogen met < 5 m verschil helemaal)
  const rest = v.at(-1) - anker
  if (rest > 0) op += rest
  else af -= rest
  return [Math.round(op), Math.round(af)]
}
