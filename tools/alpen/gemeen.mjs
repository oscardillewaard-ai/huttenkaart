// Gedeelde hulpjes voor de Alpen-pipeline (tools/alpen/). Puur Node, geen afhankelijkheden.
import { createReadStream, readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { join } from 'node:path'

export const ROOT = join(import.meta.dirname, '../..')
export const CONFIG = JSON.parse(readFileSync(join(ROOT, 'data/alpen.json'), 'utf8'))
export const TMP = process.env.ALPEN_TMP || join(ROOT, 'tmp/alpen')
export const UIT = process.env.ALPEN_UIT || join(ROOT, 'public/data/alpen')
export const UA = 'huttenkaart-bouw/2 (persoonlijk open-source project; github.com/oscardillewaard-ai/huttenkaart)'

const { oorsprong: O, maat: MAAT } = CONFIG.tegel
export const TEGEL_MAAT = MAAT
export const tegelVan = (lon, lat) => [Math.floor((lon - O.lon) / MAAT), Math.floor((lat - O.lat) / MAAT)]
export const tegelNaam = (x, y) => `x${x}y${y}`
export const tegelBbox = (x, y) => [O.lon + x * MAAT, O.lat + y * MAAT, O.lon + (x + 1) * MAAT, O.lat + (y + 1) * MAAT]
export const leesTegelNaam = (s) => { const m = /^x(-?\d+)y(-?\d+)$/.exec(s); return m ? [Number(m[1]), Number(m[2])] : null }

/** Regel voor regel een NDJSON-bestand lezen. */
export async function* ndjson(pad) {
  const rl = createInterface({ input: createReadStream(pad, { encoding: 'utf8' }), crlfDelay: Infinity })
  for await (const regel of rl) if (regel) yield JSON.parse(regel)
}

export function inVeelhoek(lon, lat, pg = CONFIG.grens) {
  let binnen = false
  for (let i = 0, j = pg.length - 1; i < pg.length; j = i++) {
    const [xi, yi] = pg[i]
    const [xj, yj] = pg[j]
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) binnen = !binnen
  }
  return binnen
}

export const getal = (v) => {
  if (v == null) return null
  const m = String(v).replace(',', '.').match(/-?\d+(\.\d+)?/)
  return m ? Number(m[0]) : null
}

export const slaap = (ms) => new Promise((r) => setTimeout(r, ms))
