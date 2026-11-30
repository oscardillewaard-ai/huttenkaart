// Cijfers per gebied (regio uit data/regios.json): hoeveel bemande hutten, via ferrata's per graad en toppen
// binnen de cirkel van de regio. Puur rekenwerk op de Alpen-data; gebruikt door de kaart (inkleuren) en het
// infokaartje bij het kiezen van een gebied. Alle getallen zijn tellingen uit OpenStreetMap (via onze data).
import { afstand } from './geo.js'

export const LANDNAAM = { AT: 'Oostenrijk', CH: 'Zwitserland', DE: 'Duitsland', IT: 'Italië', FR: 'Frankrijk', SI: 'Slovenië', LI: 'Liechtenstein' }

const binnen = (r, lon, lat) => afstand([r.lon, r.lat], [lon, lat]) <= r.km * 1000

/** Hutten en ferrata's (synchroon, uit hutten.json en ferratas.json). */
export function regioCijfers(r, { hutten, ferratas }) {
  const opp = Math.PI * r.km * r.km // km²
  const h = hutten.filter((x) => binnen(r, x.lon, x.lat))
  const f = ferratas.filter((x) => x.instap && binnen(r, x.instap[0], x.instap[1]) && (x.lengte || 0) >= 120)
  const graad = { ab: 0, c: 0, d: 0, onbekend: 0 }
  for (const x of f) {
    if (x.rang == null) graad.onbekend++
    else if (x.rang < 2.5) graad.ab++
    else if (x.rang < 3.5) graad.c++
    else graad.d++
  }
  return {
    id: r.id,
    oppervlak: Math.round(opp),
    hutten: h.filter((x) => x.bemand).length,
    bivaks: h.filter((x) => !x.bemand).length,
    ferratas: f.length,
    graad,
    // per 1000 km²: vergelijkbaar tussen grote en kleine gebieden
    ferrataDichtheid: Math.round((f.length / opp) * 1000 * 10) / 10,
    huttenDichtheid: Math.round((h.filter((x) => x.bemand).length / opp) * 1000 * 10) / 10,
  }
}

/** Toppen (asynchroon: staan in de punttegels). Telt benoemde toppen, en apart boven 3000 m. */
export function regioToppen(r, toppen) {
  const t = toppen.filter((x) => x.naam && binnen(r, x.lon, x.lat))
  const opp = Math.PI * r.km * r.km
  return { toppen: t.length, boven3000: t.filter((x) => (x.hoogte || 0) >= 3000).length, prominent: t.filter((x) => x.prominent).length, toppenDichtheid: Math.round((t.length / opp) * 1000) }
}

// ---------------- Gebieden als puzzelstukken ----------------
// Elk gebied krijgt het deel van de Alpen dat het dichtst bij zijn middelpunt ligt (Voronoi), afgesneden op de
// Alpengrens uit index.json. Zo sluiten de vlakken naadloos aan, zoals een puzzelkaart. Rekenen in een vlakke
// projectie (lengtegraad × cos(breedte)), zodat de grenzen echt halverwege liggen.
const COS = Math.cos((46.3 * Math.PI) / 180)
const naarXY = ([lon, lat]) => [lon * COS, lat]
const naarLL = ([x, y]) => [x / COS, y]

/** Sutherland–Hodgman: deel van een veelhoek aan de kant van a (half-vlak: dichter bij a dan bij b). */
function snijHalfvlak(poly, a, b) {
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const n = [b[0] - a[0], b[1] - a[1]]
  const kant = (p) => (p[0] - m[0]) * n[0] + (p[1] - m[1]) * n[1] // < 0: kant van a
  const uit = []
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    const kp = kant(p)
    const kq = kant(q)
    if (kp <= 0) uit.push(p)
    if ((kp < 0 && kq > 0) || (kp > 0 && kq < 0)) {
      const t = kp / (kp - kq)
      uit.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
    }
  }
  return uit
}

/** Vlak per gebied: [{id, ring: [[lon, lat]…], buren: [id…], kleur: 0…}]. Buren hebben nooit dezelfde kleur. */
export function regioVlakken(regios, grens, aantalKleuren = 6) {
  const rand = grens.at(-1)[0] === grens[0][0] && grens.at(-1)[1] === grens[0][1] ? grens.slice(0, -1) : grens
  const basis = rand.map(naarXY)
  const mid = regios.map((r) => naarXY([r.lon, r.lat]))
  const vlakken = regios.map((r, i) => {
    let poly = basis
    const buren = []
    for (let j = 0; j < regios.length; j++) {
      if (j === i || !poly.length) continue
      const voor = poly.length
      const na = snijHalfvlak(poly, mid[i], mid[j])
      // Snijdt de middelloodlijn het vlak, dan grenzen de gebieden aan elkaar
      if (na.length !== voor || na.some((p, k) => p !== poly[k])) buren.push(regios[j].id)
      poly = na
    }
    return { id: r.id, ring: poly.map(naarLL).map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]), burenRuw: buren }
  })
  // Echte buren: alleen als ze in elkaars lijst staan (een vroege snede kan later weer wegvallen)
  for (const v of vlakken) v.buren = v.burenRuw.filter((b) => vlakken.find((w) => w.id === b)?.burenRuw.includes(v.id))
  // Inkleuren: gulzig, gebieden met de meeste buren eerst
  const volgorde = [...vlakken].sort((a, b) => b.buren.length - a.buren.length)
  for (const v of volgorde) {
    const bezet = new Set(v.buren.map((b) => vlakken.find((w) => w.id === b).kleur).filter((k) => k != null))
    v.kleur = [...Array(aantalKleuren).keys()].find((k) => !bezet.has(k)) ?? 0
  }
  for (const v of vlakken) delete v.burenRuw
  return vlakken
}

/** Punt in veelhoek (ray casting), [lon, lat]. */
export function inRing(p, ring) {
  let binnen = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) binnen = !binnen
  }
  return binnen
}
