// Extra's bij een etappe of hut: lunchstops onderweg, een liftoptie, topuitstappen en ferrata-details.
// Puur rekenwerk op de graaf (geen DOM).
import { dijkstra, kostenVoor, padNaar } from './graaf.js'
import { padStats } from './etappe.js'
import { ferrataSnelheid, uren } from './tijd.js'
import { afstand } from './geo.js'

/** Cumulatieve afstand (m) en tijdsfractie bij elke knoop van een pad. */
function knopenLangs(g, codes) {
  const lijst = []
  let d = 0
  if (!codes.length) return lijst
  lijst.push({ n: g.van(codes[0]), d: 0 })
  for (const c of codes) { d += g.E.l[c >> 1]; lijst.push({ n: g.naar(c), d }) }
  return lijst
}

/**
 * Lunchmogelijkheden langs een etappe: eetplekken en bemande hutten die binnen `maxMin` minuten van de route
 * liggen (heen; terug telt even lang). Geeft [{id, naam, soort, omweg (min, enkele reis), km, fractie}].
 */
export function lunchstops(g, codes, kandidaten, p, { maxMin = 10, uitsluiten = [] } = {}) {
  const langs = knopenLangs(g, codes)
  if (!langs.length) return []
  const totaal = langs.at(-1).d || 1
  const wandel = { ...p, modus: 'wandel', maxFerrata: null, liften: false }
  const r = dijkstra(g, kostenVoor(g, wandel), langs.map((x) => ({ n: x.n })), { max: maxMin / 60 })
  // Van welke routeknoop komt het kortste pad? Volg prev terug tot een knoop op de route.
  const opRoute = new Map(langs.map((x) => [x.n, x.d]))
  const uit = []
  const uitSet = new Set(uitsluiten)
  for (const k of kandidaten) {
    if (k.n == null || k.n < 0 || uitSet.has(k.id)) continue
    const t = r.dist[k.n]
    if (!Number.isFinite(t)) continue
    let v = k.n
    for (let i = 0; i < 1e5 && !opRoute.has(v); i++) { const c = r.prev[v]; if (c < 0) break; v = g.van(c) }
    const d = opRoute.get(v) ?? 0
    const omweg = Math.round(t * 60 + (k.gd || 0) / 60)
    if (omweg > maxMin) continue
    if (d < 1000 || d > totaal - 300) continue // bij vertrek of aankomst is geen lunchstop
    uit.push({ id: k.id, naam: k.naam, soort: k.bemand !== undefined ? 'hut' : k.soort || 'eten', omweg, km: d / 1000, fractie: d / totaal, lon: k.lon, lat: k.lat, opening: k.opening || k.seizoen || null })
  }
  // Dubbelen (zelfde naam vlakbij) weg; sorteren op plek langs de route
  const gezien = new Set()
  return uit.sort((a, b) => a.km - b.km || a.omweg - b.omweg).filter((x) => { const s = `${x.naam}`.toLowerCase(); if (gezien.has(s)) return false; gezien.add(s); return true })
}

/**
 * Liftoptie: rekent dezelfde etappe uit mét liften. Alleen als dat een lift gebruikt en ≥ 20 min of ≥ 200 hm
 * stijgen scheelt. Geeft {codes, stats, liften:[{i, min, op, af}], scheeltUren, scheeltOp} of null.
 */
export function liftOptie(g, vanKnoop, naarKnoop, p, zonder, { extraM = 0 } = {}) {
  if (!g.liftLijst?.length) return null
  const met = { ...p, liften: true }
  const r = dijkstra(g, kostenVoor(g, met), [{ n: vanKnoop }], { doelen: [naarKnoop] })
  if (!Number.isFinite(r.dist[naarKnoop])) return null
  const codes = padNaar(g, r.prev, naarKnoop)
  const s = padStats(g, codes, met, { extraM })
  if (!s.liften.length) return null
  const scheeltUren = zonder.uren - s.uren
  const scheeltOp = zonder.op - s.op
  if (scheeltUren < 1 / 3 && scheeltOp < 200) return null
  return { codes, stats: s, liften: s.liften.map((l) => ({ ...l, lift: g.liftLijst[l.i] })), scheeltUren, scheeltOp }
}

/**
 * Topuitstappen vanaf een hut (dagtocht zonder bagage, heen en terug) of langs een route (omweg).
 * `bron` = lijst knopen (hut: één; route: alle knopen). Geeft de beste `aantal` toppen.
 */
export function topUitstappen(g, bron, toppen, p, { maxUren = 4, aantal = 3, minWinst = 80, uitsluitenBoven = Infinity } = {}) {
  const prof = { ...p, liften: false }
  const kosten = kostenVoor(g, prof)
  const heen = dijkstra(g, kosten, bron.map((n) => ({ n })), { max: maxUren })
  // Terug apart uitrekenen (niet het heenpad omdraaien): een klettersteig kan eenrichtingsverkeer zijn.
  const terugZoek = dijkstra(g, kosten, bron.map((n) => ({ n })), { max: maxUren * 1.5, terug: true })
  const uit = []
  for (const t of toppen) {
    if (t.n == null || t.n < 0 || !Number.isFinite(heen.dist[t.n])) continue
    if (t.hoogte != null && t.hoogte > uitsluitenBoven) continue
    // Eindigt het padennetwerk ver onder de top (geen pad naar de top in OSM), dan is het geen echte top-omweg
    if (t.hoogte != null && g.ne && t.hoogte - g.ne[t.n] > 80) continue
    const codes = padNaar(g, heen.prev, t.n)
    if (!codes.length) continue
    const s = padStats(g, codes, prof, { extraM: t.gd || 0 })
    if (s.op < minWinst) continue
    if (!Number.isFinite(terugZoek.dist[t.n])) continue
    const terug = padStats(g, padNaar(g, terugZoek.prev, t.n, true), prof, { extraM: t.gd || 0 })
    const rondUren = s.uren + terug.uren
    if (rondUren > maxUren * 2) continue
    const score = (t.prominent ? 2 : 0) + s.op / 400 + (t.hoogte || 0) / 3000 - rondUren / 3
    const v = g.lonlat(t.n) // knoop op de top in de graaf: via-punt als je de top meeneemt in de etappe
    uit.push({ id: t.id, naam: t.naam, hoogte: t.hoogte, lon: t.lon, lat: t.lat, via: [+v[0].toFixed(5), +v[1].toFixed(5)], heenUren: s.uren, rondUren, op: s.op + terug.op, maxSac: s.maxSac, maxFerrata: s.maxFerrata, ferrata: s.ferrata, score })
  }
  return uit.sort((a, b) => b.score - a.score).slice(0, aantal)
}

/** Geschatte tijd voor de ferrata zelf (zonder aanloop), uit lengte en hoogteverschil. */
export function ferrataTijd(f) {
  if (!f?.lengte) return null
  // Met opgeteld stijgen/dalen (sinds data v2.1) tellen tussenklimmen van een traverse mee; anders alleen netto
  return uren(f.lengte, f.op ?? f.hm ?? 0, f.af ?? 0, { snelheid: ferrataSnelheid(f.rang ?? 3) })
}

/** Instap = laagste uiteinde, uitstap = hoogste (benadering). Afstand van een punt tot de instap in m. */
export const totInstap = (f, lon, lat) => (f?.instap ? afstand([lon, lat], [f.instap[0], f.instap[1]]) : null)
