// Ontdekken: huttennetwerk, bereik en ferrata-dagtochten per hut.
// Puur rekenwerk bovenop graaf.js en etappe.js.
import { F_ONBEKEND, rangVanCode, codeFerrata } from './graad.js'
import { dijkstra, kostenVoor, padNaar, profielSleutel } from './graaf.js'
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
export function huttenNetwerk(g, huts, p, { maxUren = 6, barriere = true, snoei = true } = {}) {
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
  const lijst = [...paren.values()]
  return snoei ? snoeiOmwegen(lijst, huts) : lijst
}

/**
 * Haalt verbindingen weg die eigenlijk een omweg zijn: loop je van A naar C
 * bijna even snel via hut B (A→B plus B→C ≤ 1,2 × A→C), dan is A–C overbodig en
 * maakt het netwerk alleen onleesbaar. Alle hutten blijven bereikbaar.
 */
function snoeiOmwegen(lijst, huts) {
  const tijd = new Map()
  const t = (v) => Math.min(v.ab?.uren ?? Infinity, v.ba?.uren ?? Infinity)
  for (const v of lijst) {
    tijd.set(`${v.a}|${v.b}`, t(v))
    tijd.set(`${v.b}|${v.a}`, t(v))
  }
  return lijst.filter((v) => {
    const tv = t(v)
    for (const h of huts) {
      if (h.id === v.a || h.id === v.b) continue
      const t1 = tijd.get(`${v.a}|${h.id}`)
      const t2 = tijd.get(`${h.id}|${v.b}`)
      if (t1 !== undefined && t2 !== undefined && t1 + t2 <= tv * 1.2) return false
    }
    return true
  })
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
  // Bogen met hetzelfde ferrata-id uit de pipeline (kolom fr) horen bij elkaar; anders aaneengesloten + zelfde naam.
  const perId = new Map()
  for (const e of fe) {
    const id = E.fr ? E.fr[e] : 0
    if (!id) continue
    if (perId.has(id)) ouder.set(vind(e), vind(perId.get(id)))
    else perId.set(id, e)
  }
  for (const l of opKnoop.values()) {
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const fa = E.fr ? E.fr[l[i]] : 0
      const fb = E.fr ? E.fr[l[j]] : 0
      if ((fa && fb && fa === fb) || (!(fa && fb) && naamGelijk(g.naam(l[i]), g.naam(l[j])))) ouder.set(vind(l[i]), vind(l[j]))
    }
  }
  const groepen = new Map()
  for (const e of fe) {
    const r = vind(e)
    let gr = groepen.get(r)
    if (!gr) groepen.set(r, (gr = { bogen: [], namen: new Map(), lengte: 0, op: 0, af: 0, rang: null, onbekend: false, knopen: new Set(), fid: -1 }))
    if (E.fr && E.fr[e]) gr.fid = E.fr[e] - 1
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
    uit.push({ id: nr++, fid: gr.fid, naam, lengte: gr.lengte, op: gr.op, af: gr.af, rang: gr.rang, onbekend: gr.onbekend, bogen: gr.bogen, ingangen })
  }
  g._ferrata = uit
  return uit
}

/**
 * Voor elke ferrata-groep de kortste weg tussen elk paar ingangen, binnen de
 * graad-limiet van het profiel (te zware bogen zijn dan verboden). Per profiel
 * één keer uitgerekend. Resultaat: [{...groep, trajecten: Map("a>b" → {kost, codes})}].
 */
export function ferrataTrajecten(g, p) {
  const sleutel = profielSleutel(p)
  g._ferrataTraj ??= new Map()
  if (g._ferrataTraj.has(sleutel)) return g._ferrataTraj.get(sleutel)
  const kosten = kostenVoor(g, p)
  const E = g.E
  const uit = []
  for (const gr of ferrataGroepen(g)) {
    // Kleine, lokale Dijkstra over alleen de bogen van deze groep.
    const adj = new Map()
    for (const e of gr.bogen) {
      for (const code of [e * 2, e * 2 + 1]) {
        const van = g.van(code)
        const l = adj.get(van) ?? []
        adj.set(van, l)
        l.push(code)
      }
    }
    const trajecten = new Map()
    for (const a of gr.ingangen) {
      const dist = new Map([[a, 0]])
      const prev = new Map()
      const open = [[0, a]]
      while (open.length) {
        open.sort((x, y) => x[0] - y[0])
        const [d, u] = open.shift()
        if (d > dist.get(u)) continue
        for (const code of adj.get(u) ?? []) {
          const c = kosten[code]
          if (c === Infinity) continue
          const v = g.naar(code)
          const nd = d + c
          if (nd < (dist.get(v) ?? Infinity)) {
            dist.set(v, nd)
            prev.set(v, code)
            open.push([nd, v])
          }
        }
      }
      for (const b of gr.ingangen) {
        if (b === a || !dist.has(b)) continue
        const codes = []
        for (let v = b; v !== a; v = g.van(prev.get(v))) codes.push(prev.get(v))
        const ordenen = codes.reverse()
        trajecten.set(`${a}>${b}`, { kost: dist.get(b), codes: ordenen, lengte: ordenen.reduce((som, c) => som + E.l[c >> 1], 0) })
      }
    }
    if (trajecten.size) uit.push({ ...gr, trajecten })
  }
  g._ferrataTraj.set(sleutel, uit)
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
  const kosten = kostenVoor(g, wandel)
  const heen = dijkstra(g, kosten, [{ n: hut.n }], { max: maxUren * 1.3 })
  const terug = dijkstra(g, kosten, [{ n: hut.n }], { max: maxUren * 1.3, terug: true })
  const uit = []
  for (const gr of ferrataTrajecten(g, ALLE_FERRATA)) {
    if (gr.rang != null && gr.rang < 1 && !gr.onbekend) continue // gezekerd pad (0 / 0+), geen ferrata-dagtocht
    let beste = null
    for (const [sl, t] of gr.trajecten) {
      const [a, b] = sl.split('>').map(Number)
      if (!Number.isFinite(heen.dist[a]) || !Number.isFinite(terug.dist[b])) continue
      const totaal = heen.dist[a] + t.kost + terug.dist[b]
      if (!beste || totaal < beste.totaal) beste = { totaal, a, b, t }
    }
    if (!beste || beste.totaal > maxUren * 1.3) continue
    const codes = [...padNaar(g, heen.prev, beste.a), ...beste.t.codes, ...padNaar(g, terug.prev, beste.b, true)]
    const s = padStats(g, codes, { ...p, maxFerrata: 6 }, { extraM: (hut.nd || 0) * 2 })
    if (s.uren > maxUren) continue
    uit.push({
      ferrataId: gr.id, fid: gr.fid, naam: gr.naam, lengteF: gr.lengte, opF: gr.op, rang: gr.rang, onbekend: gr.onbekend, ferrataM: gr.lengte, uren: s.uren, afstand: s.afstand, op: s.op, af: s.af,
      grensOverschreden: p.maxFerrata != null && gr.rang != null && gr.rang > p.maxFerrata,
      ingang: g.lonlat(beste.a), uitgang: g.lonlat(beste.b), codes,
    })
  }
  return uit.sort((x, y) => x.uren - y.uren)
}

// ---------------- Eigen graden ----------------

/** Stabiele sleutel van een ferrata: naam plus plek van het begin (geen boog-nummers: die veranderen bij nieuwe data). */
export function ferrataSleutel(g, gr, ferratas = null) {
  // Liefst het kleinste OSM-way-id van de ferrata (stabiel tussen datareleases); anders naam + begin.
  if (ferratas && gr.fid >= 0 && ferratas[gr.fid]?.sleutel) return ferratas[gr.fid].sleutel
  const e = Math.min(...gr.bogen)
  const n = g.E.a[e]
  return `${gr.naam}|${g.nx[n].toFixed(3)}|${g.ny[n].toFixed(3)}`
}

/**
 * Past eigen graden toe ({sleutel: rang 0–6}): alle bogen van die ferrata krijgen die graad.
 * Zonder sleutel gelden de graden uit OpenStreetMap. Wist de rekencaches. Geeft het aantal toegepaste graden.
 */
export function zetGraden(g, eigen = {}, ferratas = null) {
  g._f0 ??= g.E.f.slice()
  const fa0 = (g._fa0 ??= g.E.fa.slice())
  for (let e = 0; e < g.m; e++) { g.E.f[e] = g._f0[e]; g.E.fa[e] = fa0[e] }
  g._ferrata = null
  g._ferrataTraj = null
  g._kostenCache.clear()
  let n = 0
  for (const gr of ferrataGroepen(g)) {
    const r = eigen[ferrataSleutel(g, gr, ferratas)]
    if (r == null) continue
    for (const e of gr.bogen) { g.E.f[e] = codeFerrata(r); g.E.fa[e] = 0 }
    n++
  }
  g._ferrata = null // groepen opnieuw berekenen met de nieuwe graden
  return n
}

/** De graad van een ferrata volgens OpenStreetMap (hoogste bekende, anders null), los van eigen graden. */
export function osmGraad(g, gr) {
  const f0 = g._f0 ?? g.E.f
  let m = null
  for (const e of gr.bogen) {
    const c = f0[e]
    if (c && c !== F_ONBEKEND) { const r = rangVanCode(c); if (m == null || r > m) m = r }
  }
  return m
}
