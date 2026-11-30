// Gedeelde hulpjes voor de tests: de echte Alpen-data laden (public/data/alpen/) zoals de app dat doet.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { AlpenData, bboxRond } from '../public/js/data.js'

const DATA = join(import.meta.dirname, '../public/data/alpen')
let data = null

export async function alpen() {
  if (!data) data = await new AlpenData(async (p) => JSON.parse(readFileSync(join(DATA, p), 'utf8'))).start()
  return data
}

/** Graaf + punten rond een plek, met knopen opgezocht (zoals rekenkern.js). */
export async function gebied(lon, lat, km = 28, { liften = true } = {}) {
  const d = await alpen()
  const bbox = bboxRond(lon, lat, km)
  const { g } = await d.graafVoor(bbox, { liften })
  const pt = await d.puntenIn(bbox)
  const metN = (x) => ({ ...x, n: x.g ? g.knoopBij(x.g) : -1 })
  const huts = d.hutten_in(bbox).map(metN)
  return { d, g, bbox, huts, toegang: pt.toegang.map(metN), eten: pt.eten.map(metN), toppen: pt.toppen.map(metN), hut: (re) => { const h = huts.find((x) => new RegExp(re, 'i').test(x.naam) && x.n >= 0); if (!h) throw new Error(`hut ${re} niet gevonden`); return h } }
}

export const fixture = (naam) => JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', naam), 'utf8')).elements
