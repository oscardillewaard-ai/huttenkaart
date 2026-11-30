// Stap 6b: de kaartversie van het hut-netwerk voor de app (het volledige netwerk staat in de release).
//   node tools/alpen/netwerk-kaart.mjs
// Per profiel alleen directe verbindingen (niet langs een andere hut), ≤ 7 uur, zonder omwegen
// (A–C valt weg als A→B→C hooguit 1,2 × zo lang duurt), met een grover vereenvoudigde lijn.
// Uitvoer: public/data/alpen/nk/<profiel>/<tegel>.json
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { vereenvoudig } from '../../public/js/geo.js'
import { UIT } from './gemeen.mjs'

const APP_PROFIELEN = ['wandel-t3', 'wandel-t4', 'ferrata-c', 'ferrata-d']
const MAX_UUR = 7

for (const prof of APP_PROFIELEN) {
  const map = join(UIT, 'n', prof)
  if (!existsSync(map)) continue
  const perTegel = new Map()
  const alle = []
  for (const f of await readdir(map)) {
    const j = JSON.parse(await readFile(join(map, f), 'utf8'))
    perTegel.set(j.tegel, [])
    for (const v of j.verbindingen) if (!v.toegang) alle.push({ ...v, tegel: j.tegel })
  }
  const tijd = new Map(alle.map((v) => [`${v.a}|${v.b}`, v.u]))
  const t = (a, b) => Math.min(tijd.get(`${a}|${b}`) ?? Infinity, tijd.get(`${b}|${a}`) ?? Infinity)
  const buren = new Map()
  for (const v of alle) { if (!buren.has(v.a)) buren.set(v.a, new Set()); buren.get(v.a).add(v.b) }
  let n = 0
  const gezien = new Set()
  for (const v of alle) {
    if (v.via !== 0 || v.u > MAX_UUR || !v.lijn) continue
    const sl = v.a < v.b ? `${v.a}|${v.b}` : `${v.b}|${v.a}`
    if (gezien.has(sl)) continue
    const tv = t(v.a, v.b)
    let omweg = false
    for (const h of buren.get(v.a) || []) { if (h !== v.b && t(v.a, h) + t(h, v.b) <= tv * 1.2) { omweg = true; break } }
    if (omweg) continue
    gezien.add(sl)
    perTegel.get(v.tegel).push({ a: v.a, b: v.b, u: v.u, km: v.km, op: v.op, af: v.af, sac: v.sac, f: v.f, fm: v.fm, fo: v.fo, gl: v.gl, lijn: vereenvoudig(v.lijn, 120).map((q) => [+q[0].toFixed(4), +q[1].toFixed(4)]) })
    n++
  }
  await mkdir(join(UIT, 'nk', prof), { recursive: true })
  for (const [tg, lijst] of perTegel) await writeFile(join(UIT, 'nk', prof, `${tg}.json`), JSON.stringify({ v: 2, profiel: prof, tegel: tg, verbindingen: lijst }))
  console.log(`${prof}: ${n} verbindingen op de kaart`)
}
