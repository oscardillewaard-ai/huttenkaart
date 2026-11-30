// De routegraaf van één gebied in het geheugen, plus kortste-pad (Dijkstra).
// Puur rekenwerk (geen DOM): draait in de browser, in een Web Worker en in Node-tests.
//
// Een boog loopt van knoop a naar b en kan in beide richtingen belopen worden.
// Een "code" is boog × 2 + richting: richting 0 = a→b, 1 = b→a.
import { ferrataSnelheid, uren, WANDEL } from './tijd.js'
import { F_ONBEKEND, rangVanCode } from './graad.js'
import { afstand, Raster, opLijnstuk } from './geo.js'

export const heeftRichting = (code) => code & 1
export const boogVan = (code) => code >> 1

export class Graaf {
  constructor(json) {
    if (json.v === 2 && json.nx) return this.vanSamengevoegd(json)
    const { nodes, edges: E } = json
    this.n = nodes.x.length
    this.m = E.a.length
    this.nx = Float64Array.from(nodes.x, (v) => v / 1e5)
    this.ny = Float64Array.from(nodes.y, (v) => v / 1e5)
    this.ne = Int16Array.from(nodes.e)
    this.E = E
    this.namen = json.namen
    this.bbox = json.bbox
    // Tussenpunten van alle bogen, absoluut gemaakt (in het bestand zijn het stappen).
    const gx = new Float64Array(E.gx.length)
    const gy = new Float64Array(E.gy.length)
    let x = 0
    let y = 0
    for (let i = 0; i < gx.length; i++) {
      x += E.gx[i]
      y += E.gy[i]
      gx[i] = x / 1e5
      gy[i] = y / 1e5
    }
    this.gx = gx
    this.gy = gy
    this.ge = Int16Array.from(E.ge)
    // Buurlijst (CSR): per knoop de codes van de bogen die er beginnen.
    const graad = new Int32Array(this.n + 1)
    for (let e = 0; e < this.m; e++) {
      graad[E.a[e] + 1]++
      graad[E.b[e] + 1]++
    }
    for (let i = 0; i < this.n; i++) graad[i + 1] += graad[i]
    this.adjStart = graad
    this.adj = new Int32Array(this.m * 2)
    const vul = graad.slice(0, this.n)
    for (let e = 0; e < this.m; e++) {
      this.adj[vul[E.a[e]]++] = e * 2
      this.adj[vul[E.b[e]]++] = e * 2 + 1
    }
    this._raster = null
    this._kostenCache = new Map()
  }

  /** Uit voegTegelsSamen() (tegels.js): alles staat al in getypte arrays. */
  vanSamengevoegd(s) {
    this.n = s.nx.length
    this.m = s.E.a.length
    this.nx = s.nx
    this.ny = s.ny
    this.ne = s.ne
    this.E = s.E
    this.namen = s.namen
    this.gx = s.gx
    this.gy = s.gy
    this.ge = s.ge
    this.sleutel = s.sleutel
    this.tegels = s.tegels
    this.bouwBuren()
    return this
  }

  bouwBuren() {
    const E = this.E
    const graad = new Int32Array(this.n + 1)
    for (let e = 0; e < this.m; e++) { graad[E.a[e] + 1]++; graad[E.b[e] + 1]++ }
    for (let i = 0; i < this.n; i++) graad[i + 1] += graad[i]
    this.adjStart = graad
    this.adj = new Int32Array(this.m * 2)
    const vul = graad.slice(0, this.n)
    for (let e = 0; e < this.m; e++) { this.adj[vul[E.a[e]]++] = e * 2; this.adj[vul[E.b[e]]++] = e * 2 + 1 }
    this._raster = null
    this._kostenCache = new Map()
  }

  /** Knoop bij een exacte OSM-coördinaat [x, y] (gehele getallen × 1e7), of -1. */
  knoopBij(xy) {
    if (!xy || !this.sleutel) return -1
    const [x, y] = xy
    const k = x >= 5e7 && x < 17e7 && y >= 43e7 && y < 43e7 + 67108864 ? (x - 5e7) * 67108864 + (y - 43e7) : `${x},${y}`
    return this.sleutel.get(k) ?? -1
  }

  van(code) { return (code & 1) === 0 ? this.E.a[code >> 1] : this.E.b[code >> 1] }
  naar(code) { return (code & 1) === 0 ? this.E.b[code >> 1] : this.E.a[code >> 1] }
  lonlat(node) { return [this.nx[node], this.ny[node]] }
  naam(e) { return this.namen[this.E.n[e]] || '' }

  /** Alle punten van een boog in looprichting: [[lon, lat, hoogte], …]. */
  punten(code) {
    const e = code >> 1
    const E = this.E
    const uit = [[this.nx[E.a[e]], this.ny[E.a[e]], this.ne[E.a[e]]]]
    for (let i = E.gs[e]; i < E.gs[e + 1]; i++) uit.push([this.gx[i], this.gy[i], this.ge[i]])
    uit.push([this.nx[E.b[e]], this.ny[E.b[e]], this.ne[E.b[e]]])
    return (code & 1) === 0 ? uit : uit.reverse()
  }

  /** Omhoog en omlaag voor een boog in looprichting. */
  opAf(code) {
    const e = code >> 1
    return (code & 1) === 0 ? [this.E.op[e], this.E.af[e]] : [this.E.af[e], this.E.op[e]]
  }

  /** Raster over alle boogpunten, om de dichtstbijzijnde boog bij een tik te vinden. */
  get raster() {
    if (!this._raster) {
      const r = new Raster(0.005)
      for (let e = 0; e < this.m; e++) {
        const p = this.punten(e * 2)
        for (let i = 0; i < p.length - 1; i++) r.voegToe((p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2, [e, i])
      }
      this._raster = r
    }
    return this._raster
  }

  /**
   * Dichtstbijzijnde boog bij een punt. `toegestaan(e)` mag bogen uitsluiten
   * (bijvoorbeeld ferrata's boven de limiet). Geeft {e, punt, d, knoop} of null.
   */
  dichtstbijzijnde(lon, lat, { straalM = 400, toegestaan = null } = {}) {
    let beste = null
    const graden = (straalM / 111000) * 1.6
    for (const [e, i] of this.raster.dichtbij(lon, lat, graden)) {
      if (toegestaan && !toegestaan(e)) continue
      const p = this.punten(e * 2)
      const r = opLijnstuk([lon, lat], p[i], p[i + 1])
      if (r.d <= straalM && (!beste || r.d < beste.d)) beste = { e, punt: r.punt, d: r.d }
    }
    if (!beste) return null
    const a = this.E.a[beste.e]
    const b = this.E.b[beste.e]
    const da = afstand([lon, lat], this.lonlat(a))
    const db = afstand([lon, lat], this.lonlat(b))
    return { ...beste, knoop: da <= db ? a : b }
  }

  /** Dichtstbijzijnde knoop (voor het snappen van een tik op de kaart als start). */
  dichtstbijzijndeKnoop(lon, lat, opties) {
    const r = this.dichtstbijzijnde(lon, lat, opties)
    return r ? { n: r.knoop, d: afstand([lon, lat], this.lonlat(r.knoop)) } : null
  }
}

// ---------------- Profielen en kosten ----------------

export const STANDAARD_PROFIEL = Object.freeze({
  modus: 'combi', // 'wandel' (geen ferrata) | 'combi' | 'ferrata'
  maxFerrata: 3, // hoogste rang die mag (3 = C); null bij 'wandel'
  maxSac: 4, // hoogste T-graad (4 = T4)
  // Ferrata-stuk zonder graad in OSM: 'nee' (streng, standaard), 'afgeleid' (mag als de rest van dezelfde ferrata
  // binnen je limiet valt; gemarkeerd) of 'ja' (altijd, met waarschuwing). Regel: onbekend blijft onbekend.
  onbekendFerrata: 'nee',
  gletsjer: false, // gletsjeroversteken toestaan (vergt ervaring en uitrusting)
  gezekerd: true, // gezekerde passages (OSM via_ferrata_scale=0: kabel als leuning, geen klettersteigset) mogen, vanaf T3
  wegen: true, // over wegen mag, tegen een kleine straf
  asfaltMijden: false, // wegen zo veel mogelijk mijden: ze tellen 3× (drukke 5×) zo zwaar; alleen als het niet anders kan
  liften: false, // kabelbanen/stoeltjesliften gebruiken (zomerbedrijf altijd zelf controleren)
  ferrataVoorkeur: 0.75, // < 1: ferrata-stukken tellen "korter" mee, zodat de router ze eerder kiest
  // Bij 'combi': 'nodig' (alleen als het niet anders kan), 'onderweg' (mag, geen omweg) of '1'/'2'/'3' (minstens zoveel
  // ferrata-dagen, omweg mag)
  ferrataKeuze: '1',
  toppen: '0', // toppen als omweg in de tocht: '0'…'3' of 'max' (waar het in de dag past)
  tempo: 1,
})

const onbekendStand = (p) => (p.onbekendFerrata === true ? 'ja' : p.onbekendFerrata === false || p.onbekendFerrata == null ? 'nee' : p.onbekendFerrata)

export const profielSleutel = (p) => JSON.stringify([p.modus, p.maxFerrata, p.maxSac, onbekendStand(p), !!p.gletsjer, p.wegen, !!p.asfaltMijden, !!p.liften, p.gezekerd !== false, p.ferrataVoorkeur, p.tempo])

/** Een 'ferrata' met graad 0 is in OSM een gezekerd wandelpad (kabels als leuning, geen klettersteigset nodig). */
export const isGezekerd = (g, e) => g.E.f[e] === 1 || g.E.f[e] === 2 // graad 0 of 0+

export const LIFT = 7
export const LIFT_WACHT_MIN = 10 // wachten/kaartje kopen, per rit (aanname)

/** Mag deze boog in deze looprichting (code) belopen worden? (eenrichting, bijv. klettersteig alleen omhoog) */
export const richtingToegestaan = (g, code) => { const ow = g.E.ow ? g.E.ow[code >> 1] : 0; return ow === 0 || (ow === 1) === ((code & 1) === 0) }

const GLETSJER_DREMPEL_M = 25 // korter stukje "gletsjer" is meestal een randfout in de kaart

/** De rang waarmee een ferrata-boog in dit profiel telt (voor toets en tijd), of null als hij niet mag. */
export function ferrataRangVoor(g, e, p) {
  const f = g.E.f[e]
  if (!f) return null
  if (f !== F_ONBEKEND) return rangVanCode(f)
  const stand = onbekendStand(p)
  const fa = g.E.fa ? g.E.fa[e] : 0
  if (stand === 'afgeleid' && fa) return rangVanCode(fa)
  if (stand === 'ja') return fa ? rangVanCode(fa) : 3
  return null
}

/** Mag een boog in dit profiel? Ferrata's: de ferrata-limiet; gewone paden: de T-limiet; gletsjers: alleen als gekozen. */
export function boogToegestaan(g, e, p) {
  if (g.E.k[e] === LIFT) return !!p.liften
  if (!p.gletsjer && g.E.gl && g.E.gl[e] > GLETSJER_DREMPEL_M) return false
  const f = g.E.f[e]
  // Gezekerd pad (graad 0 vanaf T3, 0+ vanaf T4): telt als wandelen, geen echte ferrata
  if ((f === 1 && p.maxSac >= 3) || (f === 2 && p.maxSac >= 4)) { if (p.gezekerd !== false) return true }
  if (f) {
    if (p.modus === 'wandel' || p.maxFerrata == null) return false
    // Voor een ferrata beslist de ferrata-graad, niet de T-graad: ferrata's zijn in OSM vaak T4–T6
    // getagd, ongeacht hoe makkelijk ze zijn. De T-limiet geldt alleen voor gewone paden.
    const r = ferrataRangVoor(g, e, p)
    return r != null && r <= p.maxFerrata
  }
  const s = g.E.s[e]
  if (s && s > p.maxSac) return false
  return true
}

/** Looptijd (uren) van één boog in één richting. */
export function boogUren(g, code, p = STANDAARD_PROFIEL) {
  const e = code >> 1
  if (g.E.k[e] === LIFT) return (g.E.lm[e] + LIFT_WACHT_MIN) / 60
  const [op, af] = g.opAf(code)
  const f = g.E.f[e]
  const l = g.E.l[e]
  if (!f) return uren(l, op, af, { tempo: p.tempo, snelheid: WANDEL })
  return uren(l, op, af, { tempo: p.tempo, snelheid: ferrataSnelheid(ferrataRangVoor(g, e, p) ?? 3) })
}

/**
 * Kosten per boog en richting voor een profiel: Float32Array(2·m), Infinity =
 * verboden. De kosten zijn tijd (uren) met kleine straffen: wegen tellen 15%
 * zwaarder (drukke 60%), trappen iets zwaarder, ferrata-voorkeur volgt het profiel.
 */
export function kostenVoor(g, p) {
  const sleutel = profielSleutel(p)
  const c = g._kostenCache.get(sleutel)
  if (c) return c
  const k = new Float32Array(g.m * 2)
  for (let e = 0; e < g.m; e++) {
    if (!boogToegestaan(g, e, p) || (!p.wegen && g.E.k[e] >= 3 && g.E.k[e] <= 5)) {
      k[e * 2] = k[e * 2 + 1] = Infinity
      continue
    }
    const kl = g.E.k[e]
    const weg = kl >= 3 && kl <= 5
    const straf = g.E.f[e] ? p.ferrataVoorkeur : p.asfaltMijden && weg ? (kl === 4 ? 5 : 3) : kl === 4 ? 1.6 : kl === 3 ? 1.15 : kl === 2 ? 1.1 : 1
    // Eenrichting (bijv. een klettersteig die alleen omhoog mag): de andere richting is verboden.
    const ow = g.E.ow ? g.E.ow[e] : 0
    k[e * 2] = ow === -1 ? Infinity : boogUren(g, e * 2, p) * straf
    k[e * 2 + 1] = ow === 1 ? Infinity : boogUren(g, e * 2 + 1, p) * straf
  }
  if (g._kostenCache.size > 6) g._kostenCache.clear()
  g._kostenCache.set(sleutel, k)
  return k
}

// ---------------- Dijkstra ----------------

class Heap {
  constructor(cap = 1024) {
    this.k = new Float64Array(cap)
    this.v = new Int32Array(cap)
    this.n = 0
  }
  push(key, val) {
    if (this.n === this.k.length) {
      const k = new Float64Array(this.n * 2)
      const v = new Int32Array(this.n * 2)
      k.set(this.k)
      v.set(this.v)
      this.k = k
      this.v = v
    }
    let i = this.n++
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.k[p] <= key) break
      this.k[i] = this.k[p]
      this.v[i] = this.v[p]
      i = p
    }
    this.k[i] = key
    this.v[i] = val
  }
  pop() {
    const v0 = this.v[0]
    const k0 = this.k[0]
    const n = --this.n
    if (n > 0) {
      const key = this.k[n]
      const val = this.v[n]
      let i = 0
      for (;;) {
        let c = 2 * i + 1
        if (c >= n) break
        if (c + 1 < n && this.k[c + 1] < this.k[c]) c++
        if (this.k[c] >= key) break
        this.k[i] = this.k[c]
        this.v[i] = this.v[c]
        i = c
      }
      this.k[i] = key
      this.v[i] = val
    }
    this.last = k0
    return v0
  }
}

/**
 * Kortste paden vanaf één of meer knopen.
 * @param {Float32Array} kosten uit kostenVoor()
 * @param {{n:number, t?:number}[]} bronnen startknopen (t = beginkosten)
 * @param {object} opt
 * @param {number} [opt.max] stop bij zoveel uren
 * @param {boolean} [opt.terug] bereken de weg NAAR de bron (omgekeerde richting)
 * @param {Uint8Array} [opt.barriere] knopen waar het pad niet doorheen mag (wel naartoe)
 * @param {boolean} [opt.alleenFerrata] beperk tot ferrata-bogen
 * @param {number[]} [opt.doelen] stop zodra al deze knopen vast staan
 * @returns {{dist: Float64Array, prev: Int32Array}} prev = code van de boog waarlangs de knoop bereikt is (-1 = geen)
 */
export function dijkstra(g, kosten, bronnen, { max = Infinity, terug = false, barriere = null, alleenFerrata = false, doelen = null } = {}) {
  let rest = doelen ? new Set(doelen) : null
  const dist = new Float64Array(g.n).fill(Infinity)
  const prev = new Int32Array(g.n).fill(-1)
  const heap = new Heap(4096)
  const bronSet = new Set()
  for (const b of bronnen) {
    const t = b.t ?? 0
    if (t < dist[b.n]) {
      dist[b.n] = t
      heap.push(t, b.n)
      bronSet.add(b.n)
    }
  }
  const { adjStart, adj } = g
  const f = g.E.f
  while (heap.n) {
    const u = heap.pop()
    const du = heap.last
    if (du > dist[u]) continue
    if (du > max) break
    if (rest && rest.delete(u) && rest.size === 0) break
    if (barriere && barriere[u] && !bronSet.has(u)) continue
    for (let i = adjStart[u]; i < adjStart[u + 1]; i++) {
      const code = adj[i]
      const e = code >> 1
      if (alleenFerrata && !f[e]) continue
      // Voorwaarts: de kosten van u→v zijn die van `code`. Terug: die van v→u, de andere richting.
      const c = kosten[terug ? code ^ 1 : code]
      if (c === Infinity) continue
      const v = (code & 1) === 0 ? g.E.b[e] : g.E.a[e]
      const nd = du + c
      if (nd < dist[v]) {
        dist[v] = nd
        prev[v] = code
        heap.push(nd, v)
      }
    }
  }
  return { dist, prev }
}

/** De codes van het pad bron → doel, in looprichting. Bij `terug` is het pad doel → bron. */
export function padNaar(g, prev, doel, terug = false) {
  const codes = []
  let v = doel
  for (let guard = 0; guard < 1e6; guard++) {
    const code = prev[v]
    if (code < 0) break
    if (terug) {
      // prev[v] is de code van u→v in de zoekrichting; het echte pad loopt v→u: de omgekeerde code.
      codes.push(code ^ 1)
      v = g.van(code)
    } else {
      codes.push(code)
      v = g.van(code)
    }
  }
  return terug ? codes : codes.reverse()
}
