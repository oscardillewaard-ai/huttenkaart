// De zware berekeningen achter één interface, zodat ze in een Web Worker (browser)
// of direct (Node-tests, oude browsers) kunnen draaien.
import { Graaf } from './graaf.js'
import { bereik, dagtochten, huttenNetwerk, plannbareHutten, zetGraden } from './ontdek.js'
import { genereer } from './generator.js'

export class Rekenkern {
  laad({ graph, huts, poi, graden }) {
    this.g = new Graaf(graph)
    if (graden) zetGraden(this.g, graden)
    this.huts = huts
    this.dal = poi.filter((p) => ['lift', 'ov', 'parkeer', 'dorp'].includes(p.soort) && p.n != null)
    return { knopen: this.g.n, bogen: this.g.m }
  }
  graden(eigen) {
    return zetGraden(this.g, eigen)
  }
  hutten({ onbemand = false, maxHoogte = Infinity } = {}) {
    return plannbareHutten(this.huts, { onbemand, maxHoogte })
  }
  netwerk({ profiel, maxUren, onbemand, maxHoogte }) {
    return huttenNetwerk(this.g, this.hutten({ onbemand, maxHoogte }), profiel, { maxUren })
  }
  bereik({ hutId, profiel, maxUren, onbemand }) {
    const van = this.huts.find((h) => h.id === hutId)
    return bereik(this.g, this.hutten({ onbemand }), profiel, van, maxUren)
  }
  dagtochten({ hutId, profiel, maxUren }) {
    const hut = this.huts.find((h) => h.id === hutId)
    return dagtochten(this.g, hut, profiel, { maxUren }).map(({ codes: _codes, ...rest }) => rest)
  }
  genereer({ start, opts, profiel }) {
    const r = genereer(this.g, this.hutten({ onbemand: opts.onbemand, maxHoogte: opts.maxHoogte }), this.dal, start, opts, profiel)
    r.tochten = r.tochten.map((t) => ({ ...t, etappes: t.etappes.map(({ codes: _codes, ...rest }) => rest) }))
    return r
  }
}
