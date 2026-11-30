// Stap 4 van de Alpen-pipeline: de routegraaf per tegel bouwen.
//   node tools/alpen/tegels.mjs [--bbox w,s,e,n] [--tegels x24y11,x25y11] [--werkers 4]
// Zonder keuze: alle tegels binnen de Alpengrens. Schrijft public/data/alpen/t/<tegel>.json en
// tmp/alpen/snap/<tegel>.json (welk punt aan welke knoop hangt), plus ferrata-cijfers per tegel.
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fork } from 'node:child_process'
import { cpus } from 'node:os'
import { Dem } from './dem.mjs'
import { CONFIG, inVeelhoek, leesTegelNaam, ndjson, TMP, tegelBbox, tegelNaam, tegelVan, UIT } from './gemeen.mjs'
import { bouwTegel, Gletsjers } from './tegelgraaf.mjs'

const arg = (naam) => { const i = process.argv.indexOf(naam); return i > 0 ? process.argv[i + 1] : null }
const MARGE = CONFIG.tegel.marge

async function tegelLijst() {
  const alle = (await readdir(join(TMP, 'wegen'))).map((f) => f.replace('.ndjson', ''))
  let lijst = alle.filter((n) => {
    const [x, y] = leesTegelNaam(n)
    const [w, s, e, nn] = tegelBbox(x, y)
    return [[w, s], [e, s], [w, nn], [e, nn], [(w + e) / 2, (s + nn) / 2]].some(([a, b]) => inVeelhoek(a, b))
  })
  if (arg('--tegels')) lijst = arg('--tegels').split(',')
  if (arg('--bbox')) {
    const [w, s, e, n] = arg('--bbox').split(',').map(Number)
    const [x0, y0] = tegelVan(w, s)
    const [x1, y1] = tegelVan(e, n)
    lijst = lijst.filter((t) => { const [x, y] = leesTegelNaam(t); return x >= x0 && x <= x1 && y >= y0 && y <= y1 })
  }
  return lijst.sort()
}

async function werker(tegels, fase = 2) {
  const ing = JSON.parse(await readFile(join(TMP, 'ingedeeld.json'), 'utf8'))
  const { vanWeg } = JSON.parse(await readFile(join(TMP, 'ferratas-ruw.json'), 'utf8'))
  const ferrataVanWeg = new Map(Object.entries(vanWeg).map(([k, v]) => [Number(k), v]))
  // Alleen voor een extractie van vóór v3.1 (zonder oneway in de NDJSON): eenrichtingstags uit eenrichting.py
  const eenrichtingPad = join(TMP, 'eenrichting.json')
  const extraTags = existsSync(eenrichtingPad) ? JSON.parse(await readFile(eenrichtingPad, 'utf8')) : {}
  const gl = []
  for await (const g of ndjson(join(TMP, 'gletsjers.ndjson'))) {
    let w = 180, s = 90, e = -180, n = -90
    for (const [x, y] of g.ringen[0]) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y }
    gl.push({ ...g, b: [w, s, e, n] })
  }
  // Snap-punten: hutten, eetplekken, toegangspunten, toppen, bergstations
  const punten = [
    ...ing.hutten.map((h) => ({ id: h.id, lon: h.lon, lat: h.lat, straal: h.bemand ? 300 : 200 })),
    ...ing.eten.map((e) => ({ id: e.id, lon: e.lon, lat: e.lat, straal: 150 })),
    ...ing.toegang.map((t) => ({ id: t.id, lon: t.lon, lat: t.lat, straal: t.soort === 'ov' ? 250 : 300 })),
    ...ing.toppen.map((t) => ({ id: t.id, lon: t.lon, lat: t.lat, straal: 120 })),
    ...ing.liften.map((l) => ({ id: `${l.id}b`, lon: l.berg[0], lat: l.berg[1], straal: 250 })),
  ]
  const perTegel = new Map()
  for (const p of punten) {
    const k = tegelNaam(...tegelVan(p.lon, p.lat))
    const l = perTegel.get(k)
    if (l) l.push(p); else perTegel.set(k, [p])
  }
  const dem = new Dem({ z: 13, max: 700 })
  await mkdir(join(UIT, 't'), { recursive: true })
  await mkdir(join(TMP, 'snap'), { recursive: true })
  // Fase 2: alle knip-punten (OSM-knoop-id's) uit fase 1
  let vasteKnopen = null
  if (fase === 2 && existsSync(join(TMP, 'snapknopen'))) {
    vasteKnopen = new Set()
    for (const f of await readdir(join(TMP, 'snapknopen'))) for (const k of JSON.parse(await readFile(join(TMP, 'snapknopen', f), 'utf8'))) vasteKnopen.add(k)
  }
  await mkdir(join(TMP, 'snapknopen'), { recursive: true })
  for (const naam of tegels) {
    const t0 = Date.now()
    if (fase === 1) {
      const wegen = []
      for await (const w of ndjson(join(TMP, 'wegen', `${naam}.ndjson`))) wegen.push(w)
      const { snap } = bouwTegel({ wegen, bbox: tegelBbox(...leesTegelNaam(naam)), dem: null, snapPunten: perTegel.get(naam) || [], ferrataVanWeg, alleenSnap: true })
      await writeFile(join(TMP, 'snapknopen', `${naam}.json`), JSON.stringify([...snap.values()].map((v) => v.knoop)))
      continue
    }
    const [x, y] = leesTegelNaam(naam)
    const bbox = tegelBbox(x, y)
    const groot = [bbox[0] - MARGE, bbox[1] - MARGE, bbox[2] + MARGE, bbox[3] + MARGE]
    const wegen = []
    for await (const w of ndjson(join(TMP, 'wegen', `${naam}.ndjson`))) { const x = extraTags[w.id]; if (x) Object.assign(w.t, x); wegen.push(w) }
    await dem.laad(groot)
    const gletsjers = new Gletsjers(gl.filter((g) => g.b[2] >= groot[0] && g.b[0] <= groot[2] && g.b[3] >= groot[1] && g.b[1] <= groot[3]))
    const { graaf, snap, stats } = bouwTegel({ wegen, bbox, dem, snapPunten: perTegel.get(naam) || [], gletsjers, ferrataVanWeg, vasteKnopen })
    await writeFile(join(UIT, 't', `${naam}.json`), JSON.stringify({ v: 2, tegel: naam, bbox, ...graaf }))
    // Ferrata-cijfers van deze tegel (worden in afronden.mjs opgeteld)
    const fer = {}
    const E = graaf.edges
    let xs = 0, ys = 0
    const nx = graaf.nodes.dx.map((d) => (xs += d))
    const ny = graaf.nodes.dy.map((d) => (ys += d))
    for (let e = 0; e < E.a.length; e++) {
      if (!E.fr[e]) continue
      const f = (fer[E.fr[e] - 1] ??= { l: 0, min: Infinity, max: -Infinity, minP: null, maxP: null, gl: 0, ld: 0 })
      f.l += E.l[e]
      for (const k of [E.a[e], E.b[e]]) {
        const h = graaf.nodes.e[k]
        if (h < f.min) { f.min = h; f.minP = [nx[k] / 1e7, ny[k] / 1e7] }
        if (h > f.max) { f.max = h; f.maxP = [nx[k] / 1e7, ny[k] / 1e7] }
      }
      f.ld += E.ld[e]
    }
    await writeFile(join(TMP, 'snap', `${naam}.json`), JSON.stringify({ snap: Object.fromEntries(snap), fer, stats }))
    console.log(`${naam}: ${stats.bogen} bogen, ${stats.gesnapt}/${stats.van} gesnapt, ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  }
}

if (process.argv.includes('--werker')) {
  await werker(JSON.parse(process.argv[process.argv.indexOf('--werker') + 1]), Number(process.argv[process.argv.indexOf('--werker') + 2] || 2))
} else {
  const lijst = await tegelLijst()
  const n = Math.max(1, Math.min(Number(arg('--werkers') || cpus().length), lijst.length))
  console.log(`${lijst.length} tegels, ${n} werkers`)
  // Om de beurt verdelen, zodat dichte (trage) tegels over de werkers gespreid worden.
  const delen = Array.from({ length: n }, (_, i) => lijst.filter((_, j) => j % n === i))
  // Fase 1: per tegel bepalen aan welke OSM-knoop elk punt hangt; fase 2: de graaf, met alle knip-punten
  const draai = (fase) => Promise.all(delen.map((d) => new Promise((ok, fout) => {
    const p = fork(import.meta.filename, ['--werker', JSON.stringify(d), String(fase)], { execArgv: ['--max-old-space-size=3500'] })
    p.on('exit', (c) => (c === 0 ? ok() : fout(new Error(`werker stopte met ${c}`))))
  })))
  if (!arg('--tegels') && !arg('--bbox')) await rm(join(TMP, 'snapknopen'), { recursive: true, force: true })
  await draai(1)
  await draai(2)
  if (!existsSync(join(UIT, 't'))) throw new Error('geen tegels gebouwd')
}
