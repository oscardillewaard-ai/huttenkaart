// De Alpen-data in de browser (en in Node-tests): index, hutten, ferrata's en liften in één keer; tegels van de
// routegraaf en puntbestanden (eten, toegang, toppen) op aanvraag. Geen DOM.
import { Graaf } from './graaf.js'
import { tegelsIn, voegTegelsSamen } from './tegels.js'

export class AlpenData {
  /** @param {(pad:string)=>Promise<any>} haal  JSON ophalen (browser: fetch, Node: readFile) */
  constructor(haal) {
    this.haal = haal
    this.tegelCache = new Map()
    this.puntCache = new Map()
    this.graafCache = null
  }

  async start() {
    const [index, h, f, l] = await Promise.all(['index.json', 'hutten.json', 'ferratas.json', 'liften.json'].map((p) => this.haal(p)))
    this.index = index
    this.beschikbaar = new Set(index.tegels)
    this.hutten = h.hutten
    this.hutMap = new Map(h.hutten.map((x) => [x.id, x]))
    for (const x of h.hutten) for (const a of x.alias || []) this.hutMap.set(a, x)
    this.ferratas = f.ferratas
    this.liften = l.liften
    this.liftMap = new Map(l.liften.map((x) => [x.id, x]))
    return this
  }

  heeftTegel(n) { return this.beschikbaar.has(n) }

  async tegel(n) {
    if (!this.beschikbaar.has(n)) return null
    let p = this.tegelCache.get(n)
    if (!p) {
      p = this.haal(`t/${n}.json`).catch((e) => { this.tegelCache.delete(n); throw e })
      this.tegelCache.set(n, p)
    }
    return p
  }

  async punten(n) {
    let p = this.puntCache.get(n)
    if (!p) {
      p = this.haal(`p/${n}.json`).catch(() => ({ eten: [], toegang: [], toppen: [], passen: [], dorpen: [] }))
      this.puntCache.set(n, p)
    }
    return p
  }

  /** Alle puntobjecten in een bbox, samengevoegd. */
  async puntenIn(bbox) {
    const lijst = await Promise.all(tegelsIn(bbox).map((n) => this.punten(n)))
    const uit = { eten: [], toegang: [], toppen: [], passen: [], dorpen: [] }
    const [w, s, e, nn] = bbox
    for (const p of lijst) for (const k of Object.keys(uit)) for (const x of p[k] || []) if (x.lon >= w && x.lon <= e && x.lat >= s && x.lat <= nn) uit[k].push(x)
    return uit
  }

  hutten_in([w, s, e, n]) { return this.hutten.filter((h) => h.lon >= w && h.lon <= e && h.lat >= s && h.lat <= n) }

  /**
   * Een samengevoegde graaf voor een gebied. Met `liften` komen kabelbanen erbij als bogen (k = 7).
   * Hergebruikt de vorige graaf als dezelfde tegels en liften al geladen zijn.
   */
  async graafVoor(bbox, { liften = true } = {}) {
    const namen = tegelsIn(bbox).filter((n) => this.beschikbaar.has(n)).sort()
    const sleutel = namen.join(',') + (liften ? '+l' : '')
    if (this.graafCache?.sleutel === sleutel) return this.graafCache
    const tegels = await Promise.all(namen.map((n) => this.tegel(n)))
    const [w, s, e, n] = bbox
    const extra = liften
      ? this.liften.filter((l) => l.gDal && l.gBerg && l.dal[0] >= w - 0.05 && l.dal[0] <= e + 0.05 && l.dal[1] >= s - 0.05 && l.dal[1] <= n + 0.05)
        .map((l) => ({ a: l.gDal, b: l.gBerg, l: l.lengte, duurMin: l.duurMin, id: l.id, naam: l.naam, web: l.web }))
      : []
    const samen = voegTegelsSamen(tegels, extra)
    const g = new Graaf(samen)
    g.liftLijst = extra
    this.graafCache = { sleutel, g, namen, bbox }
    return this.graafCache
  }
}

/** Ruim gebied rond een punt: straal in km → bbox. */
export function bboxRond(lon, lat, km) {
  const dLat = km / 111
  const dLon = km / (111 * Math.cos((lat * Math.PI) / 180))
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat]
}
