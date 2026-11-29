// Tochtgenerator: stelt meerdaagse huttentochten voor en legt uit waarom.
//
// Idee: elke nacht een andere hut, D dagen = D−1 nachten. Eerste dag van het
// startpunt naar hut 1, … laatste dag van de laatste hut naar het eindpunt
// (bij een lus het startpunt zelf, anders een dal-punt: halte, parkeerplaats,
// lift of dorp). We rekenen vanuit elke kandidaat-hut één keer kortste paden
// (Dijkstra) en zoeken daarna met diepte-eerst naar reeksen waarvan elke dag
// binnen de uren past. Elke reeks krijgt een score met losse, uitlegbare delen.
import { dijkstra, kostenVoor, padNaar } from './graaf.js'
import { ferrataTrajecten, dagtochten } from './ontdek.js'
import { padStats } from './etappe.js'
import { tijdTekst } from './tijd.js'
import { ferrataLabel } from './graad.js'

export const STANDAARD_OPTIES = Object.freeze({
  dagen: 4,
  maxUurPerDag: 7,
  minUurPerDag: 2.5,
  vorm: 'lus', // 'lus' | 'lineair'
  maxHoogte: 3300,
  onbemand: false,
  aantal: 4,
})

const MAX_BLAADJES = 40_000
const FERRATA_MIN_M = 120 // zo weinig ferrata telt niet als "ferrata-dag"

export function genereer(g, huts, dal, start, opts, profiel) {
  const o = { ...STANDAARD_OPTIES, ...opts }
  const p = profiel
  const nachten = o.dagen - 1
  const kosten = kostenVoor(g, p)
  const maxKost = o.maxUurPerDag * 1.35
  const kandidaten = huts.filter((h) => h.n != null && (o.onbemand || h.soort === 'bemand') && (h.hoogte == null || h.hoogte <= o.maxHoogte) && h.id !== start.id)

  // Eindpunt(en)
  const eindKnopen = o.vorm === 'lus' ? [start.n] : dal.filter((d) => d.n != null && d.n !== start.n && kmTussen(g, d.n, start.n) > 3).map((d) => d.n)
  if (!eindKnopen.length) return { tochten: [], opmerking: 'Geen eindpunt gevonden.' }

  // Zoekopdrachten: vanaf start en vanaf elke kandidaat-hut; en terug vanaf het eindpunt (hoe ver is het nog?).
  const vanStart = dijkstra(g, kosten, [{ n: start.n }], { max: maxKost })
  const vanHut = new Map()
  for (const h of kandidaten) vanHut.set(h.id, dijkstra(g, kosten, [{ n: h.n }], { max: maxKost }))
  const naarHut = new Map()
  if (p.modus !== 'wandel') for (const h of kandidaten) naarHut.set(h.id, dijkstra(g, kosten, [{ n: h.n }], { terug: true, max: maxKost }))
  const traj = p.modus !== 'wandel' ? ferrataTrajecten(g, p) : []
  const naarEind = dijkstra(g, kosten, eindKnopen.map((n) => ({ n })), { terug: true, max: maxKost * (nachten + 1) })

  // Mogelijke etappes van A (of het startpunt) naar hut B: de snelste route, en in
  // ferrata- en combi-tochten ook een variant die bewust via een ferrata loopt
  // (heen → ingang → ferrata → uitgang → hut), als die niet absurd veel omweg is.
  const cache = new Map()
  const opties = (bron, brKey, a, b) => {
    const k = `${brKey}>${b.id}`
    if (cache.has(k)) return cache.get(k)
    const lijst = []
    const extra = (a?.nd || 0) + (b?.nd || 0)
    let normaal = null
    if (Number.isFinite(bron.dist[b.n])) {
      const codes = padNaar(g, bron.prev, b.n)
      normaal = { codes, s: padStats(g, codes, p, { extraM: extra }), soort: 'normaal' }
      lijst.push(normaal)
    }
    const terugB = naarHut.get(b.id)
    if (terugB) {
      let beste = null
      for (const gr of traj) {
        for (const [sl, t] of gr.trajecten) {
          if (t.lengte < FERRATA_MIN_M) continue
          const [x, y] = sl.split('>').map(Number)
          const tot = bron.dist[x] + t.kost + terugB.dist[y]
          if (Number.isFinite(tot) && tot <= maxKost && (!beste || tot < beste.tot)) beste = { tot, x, y, t }
        }
      }
      if (beste) {
        const codes = [...padNaar(g, bron.prev, beste.x), ...beste.t.codes, ...padNaar(g, terugB.prev, beste.y, true)]
        const s = padStats(g, codes, p, { extraM: extra })
        const nuttig = s.ferrata && s.ferrataM >= FERRATA_MIN_M && (!normaal || (normaal.s.ferrataM < FERRATA_MIN_M && s.uren <= normaal.s.uren * 1.7 + 1))
        if (nuttig) lijst.push({ codes, s, soort: 'ferrata' })
      }
    }
    cache.set(k, lijst)
    return lijst
  }
  // Etappe van de laatste hut naar het eindpunt: het dichtstbijzijnde eind via de terug-zoekopdracht.
  const naarEindEtappe = (h) => {
    const k = `${h.id}>eind`
    if (cache.has(k)) return cache.get(k)
    let r = null
    if (Number.isFinite(naarEind.dist[h.n])) {
      const codes = padNaar(g, naarEind.prev, h.n, true)
      r = { codes, s: padStats(g, codes, p, { extraM: h.nd || 0 }), eindKnoop: codes.length ? g.naar(codes.at(-1)) : h.n }
    }
    cache.set(k, r)
    return r
  }

  const reeksen = []
  let blaadjes = 0
  const pad = []
  const dfs = (diepte, bron, brKey, brHut, tot) => {
    if (blaadjes > MAX_BLAADJES) return
    if (diepte === nachten) {
      const laatste = naarEindEtappe(brHut)
      if (!laatste || laatste.s.uren > o.maxUurPerDag || laatste.s.uren < 0.75) return
      blaadjes++
      reeksen.push({ huts: pad.slice(), etappes: [...tot, laatste], eindKnoop: laatste.eindKnoop })
      return
    }
    const resterend = nachten - diepte // aantal etappes na deze nacht, het laatste meegerekend
    for (const h of kandidaten) {
      if (pad.includes(h)) continue
      if (!Number.isFinite(bron.dist[h.n])) continue
      // Nog te ver van het eindpunt voor de resterende dagen? Dan hoeven we niet verder.
      if (!(naarEind.dist[h.n] <= maxKost * resterend)) continue
      for (const e of opties(bron, brKey, brHut, h)) {
        if (e.s.uren > o.maxUurPerDag || e.s.uren < o.minUurPerDag) continue
        if (e.s.hoogste != null && e.s.hoogste > o.maxHoogte) continue
        pad.push(h)
        dfs(diepte + 1, vanHut.get(h.id), h.id, h, [...tot, e])
        pad.pop()
      }
    }
  }
  if (nachten < 1) return { tochten: [], opmerking: 'Kies minstens 2 dagen.' }
  // Dag 1: van het startpunt; het startpunt zelf is een "bron" zonder hut.
  const startHut = huts.find((h) => h.id === start.id) || null
  dfs(0, vanStart, '_start', startHut, [])

  // Filteren op type en scoren
  const beoordeeld = []
  for (const r of reeksen) {
    const b = beoordeel(g, r, o, p)
    if (b) beoordeeld.push(b)
  }
  beoordeeld.sort((x, y) => y.score - x.score)

  // Gevarieerd kiezen: geen twee voorstellen met bijna dezelfde hutten.
  const gekozen = []
  for (const b of beoordeeld) {
    const set = new Set(b.huts.map((h) => h.id))
    if (gekozen.every((c) => jaccard(set, new Set(c.huts.map((h) => h.id))) < 0.5)) gekozen.push(b)
    if (gekozen.length >= o.aantal) break
  }
  return {
    tochten: gekozen.map((b, i) => ({ id: `gen${i}`, ...opmaken(g, b, start, o, p) })),
    onderzocht: reeksen.length,
    afgekapt: blaadjes > MAX_BLAADJES,
  }
}

const jaccard = (a, b) => {
  let i = 0
  for (const x of a) if (b.has(x)) i++
  return i / (a.size + b.size - i || 1)
}

function kmTussen(g, n1, n2) {
  const dx = (g.nx[n1] - g.nx[n2]) * 111 * Math.cos((g.ny[n1] * Math.PI) / 180)
  const dy = (g.ny[n1] - g.ny[n2]) * 111
  return Math.hypot(dx, dy)
}

/** Voldoet de reeks aan het tochttype, en hoe goed is hij? */
function beoordeel(g, r, o, p) {
  const st = r.etappes.map((e) => e.s)
  const metFerrata = st.map((s) => s.ferrata && s.ferrataM >= FERRATA_MIN_M)
  const aantalF = metFerrata.filter(Boolean).length
  const type = p.modus
  if (type === 'wandel' && aantalF > 0) return null
  if (type === 'ferrata' && aantalF < Math.ceil(st.length / 2)) return null
  if (type === 'combi' && (aantalF < 1 || aantalF === st.length)) return null

  // Overlap: hoeveel van een etappe loopt je al eerder gelopen hebt (heen-en-terug)?
  const gezien = new Set()
  let dubbel = 0
  let totaalM = 0
  for (const e of r.etappes) {
    for (const c of e.codes) {
      const boog = c >> 1
      const l = g.E.l[boog]
      totaalM += l
      if (gezien.has(boog)) dubbel += l
    }
    for (const c of e.codes) gezien.add(c >> 1)
  }
  const overlap = totaalM ? dubbel / totaalM : 0
  if (overlap > 0.4) return null

  const doel = o.maxUurPerDag * 0.8
  const balans = 1 - Math.min(1, st.reduce((s, x) => s + Math.abs(x.uren - doel) / doel, 0) / st.length)
  const wegAandeel = totaalM ? st.reduce((s, x) => s + x.wegM, 0) / totaalM : 0
  const zwaarste = Math.max(...st.map((s) => s.op))
  const hoogtePen = zwaarste > 1500 ? 1 - Math.min(1, (zwaarste - 1500) / 800) : 1
  const gegenrecht = r.huts.filter((h) => h.gegenrecht?.waarde === 'ja').length / r.huts.length
  const bekend = r.huts.filter((h) => h.contact?.web || h.contact?.tel).length / r.huts.length
  const onbekendF = st.some((s) => s.ferrataOnbekend) ? 1 : 0

  let ferrataDeel = 0
  if (type !== 'wandel') {
    const aandeel = st.reduce((s, x) => s + x.ferrataM, 0) / (totaalM || 1)
    const graadFit = Math.max(...st.map((s) => s.maxFerrata ?? 0)) / Math.max(1, p.maxFerrata ?? 3)
    ferrataDeel = Math.min(1, aandeel * 12) * 0.6 + Math.min(1, graadFit) * 0.4
  }
  const score = 100 * (0.34 * balans + (type === 'wandel' ? 0.2 : 0.22) * (type === 'wandel' ? 1 : ferrataDeel) + 0.14 * hoogtePen + 0.1 * (1 - Math.min(1, wegAandeel * 3)) + 0.08 * gegenrecht + 0.06 * bekend + 0.1 * (1 - overlap) - 0.06 * onbekendF)
  return { ...r, score, balans, overlap, wegAandeel, zwaarste, gegenrecht, aantalF, metFerrata, onbekendF }
}

function opmaken(g, b, start, o, p) {
  const st = b.etappes.map((e) => e.s)
  const totaal = {
    afstand: st.reduce((s, x) => s + x.afstand, 0),
    op: st.reduce((s, x) => s + x.op, 0),
    af: st.reduce((s, x) => s + x.af, 0),
    uren: st.reduce((s, x) => s + x.uren, 0),
    hoogste: Math.max(...st.map((x) => x.hoogste ?? 0)),
    maxFerrata: st.reduce((m, x) => (x.maxFerrata != null && (m == null || x.maxFerrata > m) ? x.maxFerrata : m), null),
  }
  const redenen = []
  const lang = st.map((s) => s.uren)
  redenen.push({ goed: true, tekst: `Dagen van ${tijdTekst(Math.min(...lang))} tot ${tijdTekst(Math.max(...lang))}, binnen je maximum van ${tijdTekst(o.maxUurPerDag)}.` })
  if (b.aantalF) {
    const namen = [...new Set(st.flatMap((s) => s.ferrataLijst.map((f) => f.naam)).filter((n) => n && !/naamloos/.test(n)))].slice(0, 3)
    redenen.push({ goed: true, tekst: `${b.aantalF} van ${st.length} dagen met via ferrata${namen.length ? ` (${namen.join(', ')})` : ''}, zwaarste graad ${ferrataLabel(totaal.maxFerrata)}${p.maxFerrata != null ? `, je limiet is ${ferrataLabel(p.maxFerrata)}` : ''}.` })
  } else if (p.modus === 'wandel') {
    redenen.push({ goed: true, tekst: 'Alleen wandelpaden, geen ferrata.' })
  }
  if (b.aantalF && b.aantalF < st.length) redenen.push({ goed: true, tekst: `${st.length - b.aantalF} dag${st.length - b.aantalF > 1 ? 'en' : ''} gewoon wandelen om bij te komen.` })
  if (b.zwaarste > 1500) redenen.push({ goed: false, tekst: `De zwaarste dag heeft ${b.zwaarste} m stijgen; dat is pittig.` })
  if (b.wegAandeel > 0.15) redenen.push({ goed: false, tekst: `${Math.round(b.wegAandeel * 100)}% loopt over wegen.` })
  if (b.overlap > 0.1) redenen.push({ goed: false, tekst: `${Math.round(b.overlap * 100)}% van de route loopt over paden die je al eerder liep.` })
  if (b.onbekendF) redenen.push({ goed: false, tekst: 'Eén of meer ferrata-stukken hebben geen bekende graad in OpenStreetMap; controleer dat vooraf.' })
  const gr = b.huts.filter((h) => h.gegenrecht?.waarde === 'ja').length
  redenen.push({ goed: gr > 0, tekst: gr ? `${gr} van ${b.huts.length} hutten zijn verenigingshutten (Gegenrecht verwacht).` : 'Geen verenigingshutten: ledenkorting is onwaarschijnlijk.' })
  const onbemand = b.huts.filter((h) => h.soort !== 'bemand')
  if (onbemand.length) redenen.push({ goed: false, tekst: `${onbemand.map((h) => h.naam).join(', ')}: onbemand, neem eten en slaapspullen mee.` })

  return {
    start: { type: start.type, id: start.id ?? null, n: start.n, naam: start.naam, lon: start.lon, lat: start.lat },
    eind: { n: b.eindKnoop, lon: g.nx[b.eindKnoop], lat: g.ny[b.eindKnoop] },
    huts: b.huts.map((h) => h.id),
    hutNamen: b.huts.map((h) => h.naam),
    etappes: b.etappes.map((e, i) => ({ soort: e.soort || 'normaal', via: e.soort === 'ferrata' ? ferrataViaPunt(g, e.codes) : null, van: i === 0 ? start.naam : b.huts[i - 1].naam, naar: i < b.huts.length ? b.huts[i].naam : 'Eindpunt', stats: e.s, codes: e.codes })),
    totaal,
    score: Math.round(b.score),
    tips: p.modus === 'wandel' ? [] : b.huts.map((h) => ({ hut: h.id, naam: h.naam, tochten: dagtochten(g, h, p, { maxUren: Math.min(8, o.maxUurPerDag + 1) }).filter((d) => !d.grensOverschreden).slice(0, 3).map(({ codes: _codes, ...rest }) => rest) })).filter((t) => t.tochten.length),
    redenen,
  }
}

/** Een punt midden op de langste ferrata van een etappe: zo blijft de route over die ferrata lopen als het plan opnieuw wordt uitgerekend. */
function ferrataViaPunt(g, codes) {
  let beste = null
  for (const c of codes) {
    const e = c >> 1
    if (g.E.f[e] && (!beste || g.E.l[e] > g.E.l[beste >> 1])) beste = c
  }
  if (beste == null) return null
  const pts = g.punten(beste)
  const m = pts[Math.floor(pts.length / 2)]
  return [+m[0].toFixed(5), +m[1].toFixed(5)]
}
