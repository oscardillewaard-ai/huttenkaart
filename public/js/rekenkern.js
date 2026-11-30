// De zware berekeningen achter één interface, zodat ze in een Web Worker (browser) of direct (Node-tests, oude
// browsers) kunnen draaien. Laadt zelf de Alpen-data (via de meegegeven `haal`), bouwt per gebied een graaf
// uit de tegels en geeft alleen gewone, verstuurbare objecten terug (geen boog-nummers).
import { AlpenData, bboxRond } from './data.js'
import { zetGraden } from './ontdek.js'
import { genereer } from './generator.js'
import { berekenTocht, gpxDagen } from './tochtmodel.js'
import { padLijn } from './etappe.js'

const MARGE = 0.12 // graden rond de punten van een tocht

export class Rekenkern {
  constructor(haal) {
    this.haal = haal
    this.data = null
  }

  async start() {
    if (!this.data) this.data = await new AlpenData(this.haal).start()
    return { tegels: this.data.index.tegels.length, hutten: this.data.hutten.length }
  }

  async gebied(bbox, { liften = true, graden = {} } = {}) {
    await this.start()
    const { g } = await this.data.graafVoor(bbox, { liften })
    if (g._gradenSleutel !== JSON.stringify(graden)) { zetGraden(g, graden, this.data.ferratas); g._gradenSleutel = JSON.stringify(graden) }
    const pt = await this.data.puntenIn(bbox)
    const metN = (x) => ({ ...x, n: x.g ? g.knoopBij(x.g) : -1 })
    return { g, pt, huts: this.data.hutten_in(bbox).map(metN), toegang: pt.toegang.map(metN) }
  }

  /** Tochtvoorstellen. `waar` = {lon, lat, km} (regio of startpunt). */
  async genereer({ waar, opts, profiel, startVast = null, eindVast = null, graden = {} }) {
    const km = waar.km ?? Math.min(30, 8 + opts.dagen * 3.5)
    const bbox = bboxRond(waar.lon, waar.lat, km)
    const { g, huts, toegang } = await this.gebied(bbox, { liften: !!profiel.liften, graden })
    const zoek = (p) => (p ? toegang.find((t) => t.id === p.id) || { ...p, n: p.g ? g.knoopBij(p.g) : g.dichtstbijzijndeKnoop(p.lon, p.lat, { straalM: 1500 })?.n ?? -1 } : null)
    const r = genereer(g, { huts, toegang, startVast: zoek(startVast), eindVast: zoek(eindVast) }, { centrum: [waar.lon, waar.lat], straalKm: km, ...opts, ferrataNaam: (fid) => this.data.ferratas[fid]?.naam }, profiel)
    // Ferratanamen staan soms alleen op de route-relatie: aanvullen uit de ferrata-index
    for (const t of r.tochten) for (const e of t.etappes) for (const f of e.stats.ferrataLijst || []) if (!f.naam && f.fr >= 0) f.naam = this.data.ferratas[f.fr]?.naam || ''
    return { ...r, bbox }
  }

  /** Volledige berekening van een plan: etappes met alle details, nachten, lijnen en profielen. */
  async bereken({ plan, profiel, periode = null, graden = {}, details = true }) {
    await this.start()
    const pts = []
    for (const p of [plan.start, ...(plan.huts || []).map((id) => this.data.hutMap.get(id)), plan.eind]) if (p?.lon != null) pts.push([p.lon, p.lat])
    if (!pts.length) return { etappes: [], nachten: [], totaal: null, ontbreekt: [] }
    const bbox = [Math.min(...pts.map((p) => p[0])) - MARGE, Math.min(...pts.map((p) => p[1])) - MARGE, Math.max(...pts.map((p) => p[0])) + MARGE, Math.max(...pts.map((p) => p[1])) + MARGE]
    const { g, pt } = await this.gebied(bbox, { liften: true, graden })
    const puntMap = new Map([...pt.toegang, ...pt.eten, ...pt.toppen].map((x) => [x.id, x]))
    const data = { hutten: this.data.hutMap, punten: puntMap }
    const t = berekenTocht(g, data, plan, profiel, { eten: pt.eten, toppen: pt.toppen, ferratas: this.data.ferratas, periode, details })
    const gpx = gpxDagen(g, t)
    // Verstuurbaar maken: geen codes, wel lijnen
    t.etappes = t.etappes.map(({ codes, alt, ...e }) => ({
      ...e,
      lijn: codes ? padLijn(g, codes).map((q) => [+q[0].toFixed(6), +q[1].toFixed(6), Math.round(q[2])]) : null,
      alt: alt ? { soort: alt.soort, stats: alt.stats, verschil: alt.verschil, lijn: alt.lijn } : null,
      van: e.van && { naam: e.van.naam, lon: e.van.lon, lat: e.van.lat, id: e.van.id, hut: !!e.van.hut },
      naar: e.naar && { naam: e.naar.naam, lon: e.naar.lon, lat: e.naar.lat, id: e.naar.id, hut: !!e.naar.hut },
    }))
    return { ...t, gpx, bbox }
  }
}

export { bboxRond }
