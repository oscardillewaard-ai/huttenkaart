// Meetkunde op de bol, zonder DOM en zonder netwerk. Coördinaten zijn [lon, lat].

const R = 6371008.8
const rad = Math.PI / 180

export function afstand(a, b) {
  const dLat = (b[1] - a[1]) * rad
  const dLon = (b[0] - a[0]) * rad
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)))
}

export function lengte(lijn) {
  let t = 0
  for (let i = 1; i < lijn.length; i++) t += afstand(lijn[i - 1], lijn[i])
  return t
}

/** Dichtstbijzijnde punt van `p` op lijnstuk a–b: {punt, t, d} (t = 0…1, d in m). */
export function opLijnstuk(p, a, b) {
  const k = Math.cos(p[1] * rad)
  const ax = (a[0] - p[0]) * k
  const ay = a[1] - p[1]
  const bx = (b[0] - p[0]) * k
  const by = b[1] - p[1]
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2))
  const punt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  return { punt, t, d: afstand(p, punt) }
}

/** Een raster om snel dichtstbijzijnde dingen te vinden. cel in graden. */
export class Raster {
  constructor(cel = 0.01) {
    this.cel = cel
    this.map = new Map()
  }
  sleutel(x, y) {
    return `${Math.floor(x / this.cel)},${Math.floor(y / this.cel)}`
  }
  voegToe(lon, lat, waarde) {
    const k = this.sleutel(lon, lat)
    let l = this.map.get(k)
    if (!l) this.map.set(k, (l = []))
    l.push(waarde)
  }
  /** Alle waarden in de cellen binnen `straalGraden` van het punt. */
  dichtbij(lon, lat, straalGraden) {
    const uit = []
    const x0 = Math.floor((lon - straalGraden) / this.cel)
    const x1 = Math.floor((lon + straalGraden) / this.cel)
    const y0 = Math.floor((lat - straalGraden) / this.cel)
    const y1 = Math.floor((lat + straalGraden) / this.cel)
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const l = this.map.get(`${x},${y}`)
      if (l) uit.push(...l)
    }
    return uit
  }
}

/** Douglas-Peucker; punten als [lon, lat, ...rest], tolerantie in m. */
export function vereenvoudig(punten, tolM) {
  if (punten.length < 3) return punten.slice()
  const keep = new Uint8Array(punten.length)
  keep[0] = keep[punten.length - 1] = 1
  const stack = [[0, punten.length - 1]]
  while (stack.length) {
    const [i, j] = stack.pop()
    let dmax = 0
    let imax = -1
    for (let k = i + 1; k < j; k++) {
      const d = opLijnstuk(punten[k], punten[i], punten[j]).d
      if (d > dmax) { dmax = d; imax = k }
    }
    if (dmax > tolM && imax > 0) {
      keep[imax] = 1
      stack.push([i, imax], [imax, j])
    }
  }
  return punten.filter((_, i) => keep[i])
}

export const inBbox = (p, [w, s, e, n]) => p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n
