// Ontdekken: huttennetwerk, bereik en ferrata-dagtochten per hut.
// Puur rekenwerk bovenop graaf.js en etappe.js.
import { F_ONBEKEND, rangVanCode } from './graad.js'
import { dijkstra, kostenVoor, padNaar } from './graaf.js'
import { padStats } from './etappe.js'

/** Huttenlijst die we kunnen plannen: aan het pad gesnapt, bemand (tenzij gevraagd), niet te hoog. */
export function plannbareHutten(huts, { onbemand = false, maxHoogte = Infinity } = {}) {
  return huts.filter((h) => h.n != null && (onbemand || h.soort === 'bemand') && (h.hoogte == null || h.hoogte <= maxHoogte))
}

const hutNode = (h) => ({ n: h.n })

/** Etappe tussen twee huts uit een zoekresultaat: de cijfers (zonder codes). */
function stats(g, codes, p, a, b) {
  return padStats(g, codes, p, { extraM: (a.nd || 0) + (b.nd || 0) })
}

const kort = (s) => ({
  uren: +s.uren.toFixed(2), afstand: Math.round(s.afstand), op: s.op, af: s.af, hoogste: s.hoogste,
  maxSac: s.maxSac, maxFerrata: s.maxFerrata, ferrata: s.ferrata, ferrataM: Math.round(s.ferrataM), ferrataOnbekend: s.ferrataOnbekend,
})

/**
 * Het huttennetwerk: voor elke hut de naaste hutten die je binnen `maxUren`
 * kunt bereiken zonder dwars door een andere hut te lopen (`barriere`).
 * Geeft verbindingen {a, b, ab, ba?} met cijfers per richting.
 */
export function huttenNetwerk(g, huts, p, { maxUren = 6, barriere = true } = {}) {
  const kosten = kostenVoor(g, p)
  const vlag = new Uint8Array(g.n)
  if (barriere) for (const h of huts) vlag[h.n] = 1
  const paren = new Map()
  for (const a of huts) {
    const r = dijkstra(g, kosten, [hutNode(a)], { max: maxUren * 1.5, barriere: barriere ? vlag : null })
    for (const b of huts) {
      if (b === a || b.n === a.n || !Number.isFinite(r.dist[b.n])) continue
      const codes = padNaar(g, r.prev, b.n)
      const s = stats(g, codes, p, a, b)
      if (s.uren > maxUren) continue
      const sleutel = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`
      let v = paren.get(sleutel)
      if (!v) paren.set(sleutel, (v = a.id < b.id ? { a: a.id, b: b.id } : { a: b.id, b: a.id }))
      v[a.id === v.a ? 'ab' : 'ba'] = kort(s)
    }
  }
  return [...paren.values()]
}

/** Welke hutten liggen binnen `maxUren` van een hut (of een knoop)? Gesorteerd op tijd. */
export function bereik(g, huts, p, van, maxUren) {
  const kosten = kostenVoor(g, p)
  const r = dijkstra(g, kosten, [{ n: van.n }], { max: maxUren * 1.5 })
  const uit = []
  for (const b of huts) {
    if (b.id === van.id || !Number.isFinite(r.dist[b.n])) continue
    const s = stats(g, padNaar(g, r.prev, b.n), p, van, b)
    if (s.uren <= maxUren) uit.push({ id: b.id, ...kort(s) })
  }
  // De bogen die binnen bereik liggen, voor een lichte kleur op de kaart.
  const bogen = []
  for (let e = 0; e < g.m; e++) {
    const a = g.E.a[e]
    const c = g.E.b[e]
    if (r.dist[a] * 1 <= maxUren && r.dist[c] * 1 <= maxUren) bogen.push(e)
  }
  return { huts: uit.sort((x, y) => x.uren - y.uren), bogen }
}

// ---------------- Ferrata's ----------------

const naamGelijk = (a, b) => !a || !b || a === b

/** Alle ferrata's van het gebied als groepen aaneengesloten bogen met dezelfde naam. */
export function ferrataGroepen(g) {
  if (g._ferrata) return g._ferrata
  const E = g.E
  const ouder = new Map()
  const vind = (x) => {
    while (ouder.get(x) !== x) { ouder.set(x, ouder.get(ouder.get(x))); x = ouder.get(x) }
    return x
  }
  const fe = []
  for (let e = 0; e < g.m; e++) if (E.f[e]) { fe.push(e); ouder.set(e, e) }
  const opKnoop = new Map()
  for (const e of fe) for (const n of [E.a[e], E.b[e]]) {
    const l = opKnoop.get(n) ?? []
    opKnoop.set(n, l)
    l.push(e)
  }
  for (const l of opKnoop.values()) {
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      if (naamGelijk(g.naam(l[i]), g.naam(l[j]))) ouder.set(vind(l[i]), vind(l[j]))
    }
  }
  const groepen = new Map()
  for (const e of fe) {
    const r = vind(e)
    let gr = groepen.get(r)
    if (!gr) groepen.set(r, (gr = { bogen: [], namen: new Map(), lengte: 0, op: 0, af: 0, rang: null, onbekend: false, knopen: new Set() }))
    gr.bogen.push(e)
    gr.lengte += E.l[e]
    gr.op += E.op[e]
    gr.af += E.af[e]
    const naam = g.naam(e)
    if (naam) gr.namen.set(naam, (gr.namen.get(naam) || 0) + E.l[e])
    const rg = E.f[e] === F_ONBEKEND ? null : rangVanCode(E.f[e])
    if (rg == null) gr.onbekend = true
    else if (gr.rang == null || rg > gr.rang) gr.rang = rg
    gr.knopen.add(E.a[e]).add(E.b[e])
  }
  const uit = []
  let nr = 0
  for (const gr of groepen.values()) {
    // Ingangen: knopen waar de ferrata overgaat in een gewoon pad.
    const ingangen = []
    for (const n of gr.knopen) {
      let buiten = false
      for (let i = g.adjStart[n]; i < g.adjStart[n + 1]; i++) if (!E.f[g.adj[i] >> 1]) buiten = true
      if (buiten) ingangen.push(n)
    }
    const naam = [...gr.namen.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] || 'Via ferrata (naamloos)'
    uit.push({ id: nr++, naam, lengte: gr.lengte, op: gr.op, af: gr.af, rang: gr.rang, onbekend: gr.onbekend, bogen: gr.bogen, ingangen })
  }
  g._ferrata = uit
  return uit
}

const ALLE_FERRATA = { modus: 'ferrata', maxFerrata: 6, maxSac: 6, onbekendFerrata: true, wegen: true, ferrataVoorkeur: 1, tempo: 1 }

/**
 * Via ferrata's die je als dagtocht (of op een rustdag) vanaf een hut kunt doen:
 * heen over een wandelpad naar een ingang, over de ferrata, terug naar de hut.
 * `grensOverschreden` is waar als de ferrata zwaarder is dan het profiel toestaat
 * (we tonen hem dan toch, met die waarschuwing).
 */
export function dagtochten(g, hut, p, { maxUren = 9 } = {}) {
  const wandel = { ...p, modus: 'wandel', maxFerrata: null }
  const heen = dijkstra(g, kostenVoor(g, wandel), [{ n: hut.n }], { max: maxUren * 1.3 })
  const terug = dijkstra(g, kostenVoor(g, wandel), [{ n: hut.n }], { max: maxUren * 1.3, terug: true })
  const kostFerrata = kostenVoor(g, ALLE_FERRATA)
  const uit = []
  for (const gr of ferrataGroepen(g)) {
    const kansen = gr.ingangen.filter((n) => Number.isFinite(heen.dist[n]) || Number.isFinite(terug.dist[n]))
    if (!kansen.length) continue
    let beste = null
    for (const a of gr.ingangen) {
      if (!Number.isFinite(heen.dist[a])) continue
      const binnen = dijkstra(g, kostFerrata, [{ n: a }], { alleenFerrata: true })
      for (const b of gr.ingangen) {
        if (b === a || !Number.isFinite(binnen.dist[b]) || !Number.isFinite(terug.dist[b])) continue
        const totaal = heen.dist[a] + binnen.dist[b] + terug.dist[b]
        if (!beste || totaal < beste.totaal) beste = { totaal, a, b, binnen }
      }
    }
    if (!beste || beste.totaal > maxUren * 1.3) continue
    const codes = [
      ...padNaar(g, heen.prev, beste.a),
      ...padNaar(g, beste.binnen.prev, beste.b),
      ...padNaar(g, terug.prev, beste.b, true),
    ]
    const s = padStats(g, codes, { ...p, maxFerrata: 6 }, { extraM: (hut.nd || 0) * 2 })
    if (s.uren > maxUren) continue
    uit.push({
      ferrataId: gr.id, naam: gr.naam, rang: gr.rang, onbekend: gr.onbekend, ferrataM: gr.lengte, uren: s.uren, afstand: s.afstand, op: s.op, af: s.af,
      grensOverschreden: p.maxFerrata != null && gr.rang != null && gr.rang > p.maxFerrata,
      ingang: g.lonlat(beste.a), uitgang: g.lonlat(beste.b),
    })
  }
  return uit.sort((x, y) => x.uren - y.uren)
}
