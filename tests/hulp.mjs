// Gedeelde hulpjes voor de tests: de echte gebiedspakketten laden.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Graaf } from '../public/js/graaf.js'

const DATA = join(import.meta.dirname, '../public/data')
const cache = new Map()

export function pakket(id) {
  if (cache.has(id)) return cache.get(id)
  const lees = (n) => JSON.parse(readFileSync(join(DATA, id, n), 'utf8'))
  const graph = lees('graph.json')
  const huts = lees('huts.json').huts
  const poiJ = lees('poi.json')
  const p = {
    id, graph, huts, poi: poiJ.poi, meta: lees('meta.json'),
    g: new Graaf(graph),
    hut: (re) => { const h = huts.find((x) => new RegExp(re, 'i').test(x.naam) && x.n != null); if (!h) throw new Error(`hut ${re} niet gevonden`); return h },
  }
  p.data = { hutten: new Map(huts.map((h) => [h.id, h])), poi: new Map(p.poi.map((x) => [x.id, x])) }
  cache.set(id, p)
  return p
}

export const fixture = (naam) => JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', naam), 'utf8')).elements
