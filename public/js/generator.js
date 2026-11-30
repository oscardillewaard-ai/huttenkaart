// Tochtgenerator ("maak een tocht zoals Mountain Beat"): stelt complete meerdaagse huttentochten voor, elke nacht
// een andere hut, beginnend bij een TOEGANGSPUNT (parkeerplaats, ov-halte of dalstation van een lift).
//
// Werkwijze (alles op de samengevoegde tegelgraaf, in de worker):
//  1. Kandidaat-hutten: bemand (of ook onbemand), niet hoger dan de max. hoogte, niet dicht in de gekozen periode.
//  2. Startpunten rangschikken: één omgekeerde Dijkstra vanaf alle hutten geeft per toegangspunt de looptijd naar
//     de dichtstbijzijnde hut; daarbij een bonus voor soort (ov én parkeren, lift als liften mogen) en gegevens.
//  3. Per startpunt een diepte-eerst-zoektocht over reeksen hutten waarbij elke dag binnen de uren en
//     hoogtemeters past (met een variant die bewust via een ferrata loopt in ferrata/combi-tochten).
//  4. Elke reeks krijgt een score met losse, uitlegbare delen; gevarieerd kiezen (niet twee keer bijna
//     dezelfde hutten). Lineair: eindigen bij een ander toegangspunt (terugweg rekent de app apart uit).
import { dijkstra, kostenVoor, padNaar } from './graaf.js'
import { ferrataTrajecten } from './ontdek.js'
import { padLijn, padStats, routeVia } from './etappe.js'
import { tijdTekst } from './tijd.js'
import { ferrataLabel } from './graad.js'
import { openInPeriode } from './seizoen.js'
import { afstand, vereenvoudig } from './geo.js'

export const STANDAARD_OPTIES = Object.freeze({
  dagen: 5,
  maxUurPerDag: 7,
  minUurPerDag: 2.5,
  maxHmPerDag: 1400,
  vorm: 'lus', // 'lus' | 'lineair'
  maxHoogte: 3300,
  onbemand: false,
  aantal: 4,
  startAantal: 6,
  periode: null, // {van:'2027-09-02', tot:'2027-09-06'}
})

const MAX_BLAADJES = 60_000
const FERRATA_MIN_M = 120 // zo weinig ferrata telt niet als "ferrata-dag"
/** Hoeveel ferrata-dagen een combinatietocht minstens moet hebben (0 = geen eis: alleen als nodig of onderweg). */
export const minFerrataDagen = (p) => (p.modus !== 'combi' ? 0 : ['nodig', 'onderweg'].includes(p.ferrataKeuze) ? 0 : Number(p.ferrataKeuze || 1))

/** Score van een toegangspunt als start (los van de route). */
export function toegangScore(t, uurNaarHut, p) {
  let s = 0
  const redenen = []
  if (t.soort === 'parkeer') { s += 2; redenen.push('parkeerplaats'); if (t.capaciteit) { s += Math.min(1, t.capaciteit / 100); redenen.push(`${t.capaciteit} plekken`) } if (t.naam) s += 0.5; if (t.kosten === 'gratis') { s += 0.3; redenen.push('gratis') } }
  if (t.soort === 'ov') { s += t.ovSoort === 'trein' ? 2.5 : 2; redenen.push(t.ovSoort === 'trein' ? 'treinstation' : 'bushalte') }
  if (t.soort === 'lift') { s += p.liften ? 2.5 : -5; redenen.push('dalstation lift') }
  if (t.ovDichtbij) { s += 1; redenen.push('ov in de buurt') }
  if (t.parkeerDichtbij) { s += 0.7; redenen.push('parkeren in de buurt') }
  // Eerste dag: liefst 2–5 uur naar de eerste hut
  const u = uurNaarHut
  s += u < 1 ? -1 : u <= 5 ? 1.5 : u <= 6.5 ? 0.5 : -1
  return { s, redenen }
}

/**
 * @param {import('./graaf.js').Graaf} g
 * @param {{huts:object[], toegang:object[], startVast?:object, eindVast?:object}} invoer  objecten met `n` (knoop)
 * @param {object} opts  zie STANDAARD_OPTIES
 * @param {object} p     profiel (graaf.js)
 * @returns {{tochten:object[], starts:object[], onderzocht:number, afgekapt:boolean, opmerking?:string}}
 */
export function genereer(g, invoer, opts, p) {
  const o = { ...STANDAARD_OPTIES, ...opts }
  const nachten = o.dagen - 1
  if (nachten < 1) return { tochten: [], starts: [], onderzocht: 0, opmerking: 'Kies minstens 2 dagen.' }
  const kosten = kostenVoor(g, p)
  const maxKost = o.maxUurPerDag * 1.35
  const per = o.periode
  const kandidaten = invoer.huts.filter((h) => {
    if (h.n == null || h.n < 0) return false
    if (!o.onbemand && !h.bemand) return false
    if (h.hoogte != null && h.hoogte > o.maxHoogte) return false
    // Nacht i valt op periode.van + i; een hut die volgens OSM dicht is in de hele periode valt af
    if (per?.van && openInPeriode(h.seizoen, per.van, per.tot || per.van) === false) return false
    return true
  })
  if (!kandidaten.length) return { tochten: [], starts: [], onderzocht: 0, opmerking: 'Geen hutten die passen in dit gebied, je periode en je maximale hoogte.' }

  // 2. Startpunten
  const naarHutMulti = dijkstra(g, kosten, kandidaten.map((h) => ({ n: h.n })), { terug: true, max: maxKost })
  const toegang = invoer.toegang.filter((t) => t.n != null && t.n >= 0 && (p.liften || t.soort !== 'lift'))
  // ov/parkeren in de buurt van elkaar
  for (const t of toegang) {
    t.ovDichtbij = t.soort !== 'ov' && toegang.some((q) => q.soort === 'ov' && afstand([q.lon, q.lat], [t.lon, t.lat]) < 400)
    t.parkeerDichtbij = t.soort !== 'parkeer' && toegang.some((q) => q.soort === 'parkeer' && afstand([q.lon, q.lat], [t.lon, t.lat]) < 400)
  }
  let starts
  if (invoer.startVast) starts = [{ ...invoer.startVast, score: 0, redenen: ['door jou gekozen'] }]
  else {
    const kand = []
    // Wat is er in de buurt te beleven? Hutten binnen 6 km en (bij ferrata/combi) ferrata's binnen 8 km hemelsbreed.
    const ferrataPunten = p.modus === 'wandel' ? [] : ferrataTrajecten(g, p).filter((gr) => gr.rang != null && gr.rang >= 1 && gr.lengte >= FERRATA_MIN_M).map((gr) => g.lonlat(gr.ingangen[0]))
    const kern = o.centrum && o.straalKm ? o.centrum : null
    for (const t of toegang) {
      const u = naarHutMulti.dist[t.n]
      if (!Number.isFinite(u) || u < 0.5) continue
      const { s, redenen } = toegangScore(t, u, p)
      const hutten = kandidaten.filter((h) => afstand([h.lon, h.lat], [t.lon, t.lat]) < 6000).length
      const ferr = ferrataPunten.filter((q) => afstand(q, [t.lon, t.lat]) < 8000).length
      let extra = Math.min(6, hutten) * 0.35 + Math.min(5, ferr) * 0.45
      if (hutten) redenen.push(`${hutten} hutten binnen 6 km`)
      if (ferr) redenen.push(`${ferr} ferrata's binnen 8 km`)
      if (kern) {
        const d = afstand(kern, [t.lon, t.lat]) / 1000
        if (d > o.straalKm * 0.5) extra -= ((d - o.straalKm * 0.5) / (o.straalKm * 0.5)) * 2 // buiten de kern van de regio
      }
      kand.push({ ...t, uurNaarHut: u, score: s + extra, redenen })
    }
    kand.sort((a, b) => b.score - a.score)
    starts = []
    for (const k of kand) {
      if (starts.some((s) => afstand([s.lon, s.lat], [k.lon, k.lat]) < 2500)) continue
      starts.push(k)
      if (starts.length >= o.startAantal) break
    }
  }
  if (!starts.length) return { tochten: [], starts: [], onderzocht: 0, opmerking: 'Geen toegangspunt (parkeren, ov of lift) binnen een dagmars van een hut gevonden.' }

  // 3. Zoeken per start
  const vanHut = new Map()
  const vanH = (h) => { if (!vanHut.has(h.id)) vanHut.set(h.id, dijkstra(g, kosten, [{ n: h.n }], { max: maxKost })); return vanHut.get(h.id) }
  const naarHut = new Map()
  const naarH = (h) => { if (!naarHut.has(h.id)) naarHut.set(h.id, dijkstra(g, kosten, [{ n: h.n }], { terug: true, max: maxKost })); return naarHut.get(h.id) }
  // Omwegen langs ferrata's alleen als je ferrata-dagen wilt (type ferrata, of combinatie met "minstens N")
  const traj = p.modus === 'ferrata' || (p.modus === 'combi' && minFerrataDagen(p) > 0) ? ferrataTrajecten(g, p) : []
  const cache = new Map()
  const opties = (bron, brKey, a, b) => {
    const k = `${brKey}>${b.id}`
    if (cache.has(k)) return cache.get(k)
    const lijst = []
    const extra = (a?.gd || 0) + (b?.gd || 0)
    let normaal = null
    if (Number.isFinite(bron.dist[b.n])) {
      const codes = padNaar(g, bron.prev, b.n)
      normaal = { codes, s: padStats(g, codes, p, { extraM: extra }), soort: 'normaal' }
      lijst.push(normaal)
    }
    if (traj.length) {
      const terugB = naarH(b)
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

  const reeksen = []
  let blaadjes = 0
  for (const start of starts) {
    // Eindpunten: lus = het startpunt; lineair = andere toegangspunten (≥ 4 km verder), liefst met ov
    const eind = o.vorm === 'lus'
      ? [start]
      : invoer.eindVast ? [invoer.eindVast] : toegang.filter((t) => t.n !== start.n && afstand([t.lon, t.lat], [start.lon, start.lat]) > 4000 && (t.soort === 'ov' || t.ovDichtbij || t.soort === 'parkeer'))
    if (!eind.length) continue
    const eindVan = new Map(eind.map((t) => [t.n, t]))
    const naarEind = dijkstra(g, kosten, eind.map((t) => ({ n: t.n, t: t.soort === 'ov' || t.ovDichtbij ? 0 : 0.3 })), { terug: true, max: maxKost * (nachten + 1) })
    const vanStart = dijkstra(g, kosten, [{ n: start.n }], { max: maxKost })
    const eindCache = new Map()
    const naarEindEtappe = (h) => {
      if (eindCache.has(h.id)) return eindCache.get(h.id)
      let r = null
      if (Number.isFinite(naarEind.dist[h.n])) {
        const codes = padNaar(g, naarEind.prev, h.n, true)
        const eindKnoop = codes.length ? g.naar(codes.at(-1)) : h.n
        const doel = eindVan.get(eindKnoop)
        r = { codes, s: padStats(g, codes, p, { extraM: (h.gd || 0) + (doel?.gd || 0) }), eind: doel || null }
      }
      eindCache.set(h.id, r)
      return r
    }
    const pad = []
    const startKey = `s${start.n}`
    const dfs = (diepte, bron, brKey, brHut, tot) => {
      if (blaadjes > MAX_BLAADJES * (starts.indexOf(start) + 1) / starts.length) return
      if (diepte === nachten) {
        const laatste = naarEindEtappe(brHut)
        if (!laatste?.eind || laatste.s.uren > o.maxUurPerDag || laatste.s.uren < 0.75 || laatste.s.op > o.maxHmPerDag) return
        if (laatste.s.hoogste != null && laatste.s.hoogste > o.maxHoogte) return
        blaadjes++
        reeksen.push({ start, huts: pad.slice(), etappes: [...tot, laatste], eind: laatste.eind })
        return
      }
      const resterend = nachten - diepte
      for (const h of kandidaten) {
        if (pad.includes(h)) continue
        if (!Number.isFinite(bron.dist[h.n])) continue
        if (!(naarEind.dist[h.n] <= maxKost * resterend)) continue
        for (const e of opties(bron, brKey, brHut, h)) {
          if (e.s.uren > o.maxUurPerDag || e.s.uren < o.minUurPerDag) continue
          if (e.s.op > o.maxHmPerDag) continue
          if (e.s.hoogste != null && e.s.hoogste > o.maxHoogte) continue
          pad.push(h)
          dfs(diepte + 1, vanH(h), h.id, h, [...tot, e])
          pad.pop()
        }
      }
    }
    dfs(0, vanStart, startKey, null, [])
  }

  // 4. Beoordelen en kiezen
  const afgewezen = {}
  const beoordeeld = reeksen.map((r) => beoordeel(g, r, o, p, afgewezen)).filter(Boolean)
  beoordeeld.sort((x, y) => y.score - x.score)
  const gekozen = []
  for (const b of beoordeeld) {
    const set = new Set(b.huts.map((h) => h.id))
    if (gekozen.every((c) => jaccard(set, new Set(c.huts.map((h) => h.id))) < 0.5)) gekozen.push(b)
    if (gekozen.length >= o.aantal) break
  }
  return {
    tochten: gekozen.map((b, i) => ({ id: `gen${i}`, ...opmaken(g, gelijkAanPlan(g, b, p), o, p) })),
    starts: starts.map(({ n: _n, ...s }) => s),
    onderzocht: reeksen.length,
    afgekapt: blaadjes > MAX_BLAADJES,
    afgewezen,
    opmerking: gekozen.length ? null : reeksen.length ? `Wel ${reeksen.length} reeksen gevonden, maar geen enkele past: ${Object.entries(afgewezen).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} (${v}×)`).join(', ')}.` : 'Geen tocht gevonden die binnen je uren, hoogtemeters en graden past. Probeer meer uren per dag, een dag minder, of een hogere graad.',
  }
}

/** Etappes herberekenen zoals het opgeslagen plan dat doet (met via-punten op ferrata-instap en -uitstap). */
function gelijkAanPlan(g, b, p) {
  const knopen = [b.start.n, ...b.huts.map((h) => h.n), b.eind ? b.eind.n : b.start.n]
  const gd = [b.start.gd || 0, ...b.huts.map((h) => h.gd || 0), (b.eind || b.start).gd || 0]
  const etappes = b.etappes.map((e, i) => {
    const vias = e.soort === 'ferrata' ? ferrataViaPunten(g, e.codes) : []
    const r = zoalsPlan(g, p, knopen[i], knopen[i + 1], vias, gd[i] + gd[i + 1])
    return r ? { ...e, codes: r.codes, s: r.s, vias } : { ...e, vias }
  })
  return { ...b, etappes }
}

const jaccard = (a, b) => {
  let i = 0
  for (const x of a) if (b.has(x)) i++
  return i / (a.size + b.size - i || 1)
}

/** Voldoet de reeks aan het tochttype, en hoe goed is hij? */
function beoordeel(g, r, o, p, afgewezen = {}) {
  const nee = (reden) => { afgewezen[reden] = (afgewezen[reden] || 0) + 1; return null }
  const st = r.etappes.map((e) => e.s)
  const metFerrata = st.map((s) => s.ferrata && s.ferrataM >= FERRATA_MIN_M)
  const aantalF = metFerrata.filter(Boolean).length
  const type = p.modus
  if (type === 'wandel' && aantalF > 0) return nee('ferrata in een wandeltocht')
  if (type === 'ferrata' && aantalF < Math.ceil(st.length / 2)) return nee('te weinig ferrata-dagen')
  const minF = minFerrataDagen(p)
  if (type === 'combi' && minF > 0 && aantalF < Math.min(minF, st.length - 1)) return nee(minF > 1 ? 'te weinig ferrata-dagen' : 'geen ferrata-dag')
  if (type === 'combi' && minF > 0 && minF < st.length && aantalF === st.length) return nee('alleen ferrata-dagen')

  const gezien = new Set()
  let dubbel = 0
  let totaalM = 0
  for (const e of r.etappes) {
    for (const c of e.codes) {
      const l = g.E.l[c >> 1]
      totaalM += l
      if (gezien.has(c >> 1)) dubbel += l
    }
    for (const c of e.codes) gezien.add(c >> 1)
  }
  const overlap = totaalM ? dubbel / totaalM : 0
  if (overlap > 0.4) return nee('te veel dubbel gelopen')
  // Dezelfde ferrata op twee dagen (heen en terug, of twee keer dezelfde wand) is geen leuke tocht.
  if (g.E.fr) {
    const perF = new Map()
    r.etappes.forEach((e, i) => {
      for (const c of e.codes) {
        const f = g.E.fr[c >> 1]
        if (!f) continue
        const x = perF.get(f) ?? new Map()
        perF.set(f, x)
        x.set(i, (x.get(i) || 0) + g.E.l[c >> 1])
      }
    })
    for (const x of perF.values()) {
      const dagen = [...x.values()].filter((m) => m >= 150)
      if (dagen.length > 1) return nee('dezelfde ferrata op twee dagen')
    }
  }

  const doel = o.maxUurPerDag * 0.8
  const balans = 1 - Math.min(1, st.reduce((s, x) => s + Math.abs(x.uren - doel) / doel, 0) / st.length)
  const wegAandeel = totaalM ? st.reduce((s, x) => s + x.wegM, 0) / totaalM : 0
  const zwaarste = Math.max(...st.map((s) => s.op))
  const hmPen = zwaarste > o.maxHmPerDag * 0.9 ? 0.7 : 1
  const gegenrecht = r.huts.filter((h) => h.gegenrecht?.waarde === 'ja').length / r.huts.length
  const bekend = r.huts.filter((h) => h.contact?.web || h.contact?.tel).length / r.huts.length
  const onbekendF = st.some((s) => s.ferrataOnbekend) ? 1 : 0
  const startScore = Math.max(0, Math.min(1, (r.start.score ?? 3) / 6))
  const openOnbekend = o.periode?.van ? r.huts.filter((h) => openInPeriode(h.seizoen, o.periode.van, o.periode.tot || o.periode.van) == null).length / r.huts.length : 0
  const eindOv = r.eind && (r.eind.soort === 'ov' || r.eind.ovDichtbij) ? 1 : 0

  let ferrataDeel = 0
  if (type !== 'wandel') {
    const aandeel = st.reduce((s, x) => s + x.ferrataM, 0) / (totaalM || 1)
    const graadFit = Math.max(...st.map((s) => s.maxFerrata ?? 0)) / Math.max(1, p.maxFerrata ?? 3)
    ferrataDeel = Math.min(1, aandeel * 12) * 0.6 + Math.min(1, graadFit) * 0.4
  }
  const score = 100 * (0.3 * balans + (type === 'wandel' ? 0.18 : 0.22) * (type === 'wandel' ? 1 : ferrataDeel) + 0.1 * hmPen + 0.08 * (1 - Math.min(1, wegAandeel * 3)) + 0.07 * gegenrecht + 0.05 * bekend + 0.08 * (1 - overlap) + 0.08 * startScore + (o.vorm === 'lineair' ? 0.04 * eindOv : 0) - 0.05 * onbekendF - 0.04 * openOnbekend)
  return { ...r, score, balans, overlap, wegAandeel, zwaarste, gegenrecht, aantalF, metFerrata, onbekendF, openOnbekend }
}

const kortPunt = (t) => t && ({ type: 'toegang', id: t.id, naam: t.naam || (t.bij ? `${soortNaam(t)} bij ${t.bij}` : soortNaam(t)), soort: t.soort, lon: t.lon, lat: t.lat, g: t.g })
export const soortNaam = (t) => (t.soort === 'parkeer' ? 'Parkeerplaats' : t.soort === 'ov' ? 'Halte' : t.soort === 'lift' ? 'Dalstation' : 'Startpunt')

function opmaken(g, b, o, p) {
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
  redenen.push({ goed: true, tekst: `Start bij ${b.start.naam || soortNaam(b.start)} (${(b.start.redenen || []).join(', ')}).` })
  redenen.push({ goed: true, tekst: `Dagen van ${tijdTekst(Math.min(...lang))} tot ${tijdTekst(Math.max(...lang))}, binnen je maximum van ${tijdTekst(o.maxUurPerDag)}; zwaarste dag ${b.zwaarste} m stijgen (max. ${o.maxHmPerDag}).` })
  if (b.aantalF) {
    const namen = [...new Set(st.flatMap((s) => s.ferrataLijst.filter((f) => f.m >= FERRATA_MIN_M).map((f) => f.naam || o.ferrataNaam?.(f.fr))).filter((n) => n && !/naamloos/.test(n)))].slice(0, 3)
    redenen.push({ goed: true, tekst: `${b.aantalF} van ${st.length} dagen met via ferrata${namen.length ? ` (${namen.join(', ')})` : ''}, zwaarste graad ${ferrataLabel(totaal.maxFerrata)}${p.maxFerrata != null ? `, je limiet is ${ferrataLabel(p.maxFerrata)}` : ''}.` })
  } else if (p.modus === 'wandel') redenen.push({ goed: true, tekst: 'Alleen wandelpaden, geen ferrata.' })
  else if (p.ferrataKeuze === 'nodig') redenen.push({ goed: true, tekst: 'Geen ferrata nodig om van hut naar hut te komen.' })
  if (p.modus === 'combi' && p.ferrataKeuze === 'onderweg') redenen.push({ goed: true, tekst: 'Geen omwegen voor ferrata\'s; alleen wat op de route ligt.' })
  if (b.aantalF && b.aantalF < st.length) redenen.push({ goed: true, tekst: `${st.length - b.aantalF} dag${st.length - b.aantalF > 1 ? 'en' : ''} gewoon wandelen om bij te komen.` })
  if (o.vorm === 'lus') redenen.push({ goed: true, tekst: 'Lus: je eindigt bij je auto.' })
  else redenen.push({ goed: !!(b.eind?.soort === 'ov' || b.eind?.ovDichtbij), tekst: `Lineair: je eindigt bij ${b.eind?.naam || soortNaam(b.eind || {})}${b.eind?.soort === 'ov' || b.eind?.ovDichtbij ? ' (met ov terug te komen)' : ''}. De terugweg staat bij de tocht.` })
  if (b.wegAandeel > 0.15) redenen.push({ goed: false, tekst: `${Math.round(b.wegAandeel * 100)}% loopt over wegen.` })
  if (b.overlap > 0.1) redenen.push({ goed: false, tekst: `${Math.round(b.overlap * 100)}% van de route loopt over paden die je al eerder liep.` })
  if (b.onbekendF) redenen.push({ goed: false, tekst: 'Eén of meer ferrata-stukken hebben geen bekende graad in OpenStreetMap; controleer dat vooraf.' })
  if (b.openOnbekend) redenen.push({ goed: false, tekst: `Van ${Math.round(b.openOnbekend * b.huts.length)} hut(ten) is het seizoen onbekend: check de openingsdata.` })
  const gr = b.huts.filter((h) => h.gegenrecht?.waarde === 'ja').length
  redenen.push({ goed: gr > 0, tekst: gr ? `${gr} van ${b.huts.length} hutten zijn clubhutten (ledentarief verwacht).` : 'Geen clubhutten: ledenkorting is onwaarschijnlijk.' })
  const onbemand = b.huts.filter((h) => !h.bemand)
  if (onbemand.length) redenen.push({ goed: false, tekst: `${onbemand.map((h) => h.naam).join(', ')}: onbemand, neem eten en slaapspullen mee.` })
  if (st.some((s) => s.gletsjerM > 25)) redenen.push({ goed: false, tekst: 'Gletsjeroversteek: ervaring en uitrusting nodig.' })

  return {
    plan: {
      start: kortPunt(b.start),
      huts: b.huts.map((h) => h.id),
      eind: o.vorm === 'lus' ? kortPunt(b.start) : kortPunt(b.eind),
      vias: b.etappes.map((e) => e.vias || []),
    },
    vorm: o.vorm,
    hutNamen: b.huts.map((h) => h.naam),
    // Lijn per etappe (vereenvoudigd tot ~25 m) om de voorstellen naast elkaar op de kaart te tekenen
    etappes: b.etappes.map((e, i) => ({ soort: e.soort || 'normaal', van: i === 0 ? b.start.naam || soortNaam(b.start) : b.huts[i - 1].naam, naar: i < b.huts.length ? b.huts[i].naam : b.eind?.naam || soortNaam(b.eind || {}), stats: e.s, lijn: e.codes?.length ? vereenvoudig(padLijn(g, e.codes), 25).map((q) => [+q[0].toFixed(5), +q[1].toFixed(5)]) : [] })),
    hutPunten: b.huts.map((h) => [h.lon, h.lat]),
    totaal,
    score: Math.round(b.score),
    redenen,
  }
}

/**
 * Via-punten voor een ferrata-etappe: midden op de eerste en de laatste boog van het langste aaneengesloten
 * ferrata-stuk (graad > 0+). Zo loopt de route bij het opnieuw uitrekenen van het plan over de hele ferrata
 * (instap tot uitstap) en niet maar over één boog ervan.
 */
export function ferrataViaPunten(g, codes) {
  let beste = null
  let huidig = null
  for (let i = 0; i < codes.length; i++) {
    const e = codes[i] >> 1
    if (g.E.f[e] > 2) {
      if (!huidig) huidig = { van: i, tot: i, m: 0 }
      huidig.tot = i
      huidig.m += g.E.l[e]
      if (!beste || huidig.m > beste.m) beste = { ...huidig }
    } else huidig = null
  }
  if (!beste) return []
  const midden = (c) => { const pts = g.punten(c); const m = pts[Math.floor(pts.length / 2)]; return [+m[0].toFixed(5), +m[1].toFixed(5)] }
  const uit = [midden(codes[beste.van])]
  if (beste.tot !== beste.van) uit.push(midden(codes[beste.tot]))
  return uit
}

/**
 * Een etappe precies zo uitrekenen als het opgeslagen plan straks doet (routeVia met dezelfde via-punten), zodat
 * het voorstel en de tocht dezelfde cijfers tonen.
 */
function zoalsPlan(g, p, vanN, naarN, vias, extraM) {
  const viaBogen = vias.map(([lon, lat]) => g.dichtstbijzijnde(lon, lat, { straalM: 350 })).filter(Boolean).map((v) => ({ e: v.e }))
  const r = routeVia(g, p, vanN, naarN, viaBogen)
  return r ? { codes: r.codes, s: padStats(g, r.codes, p, { extraM }) } : null
}
export { zoalsPlan }
