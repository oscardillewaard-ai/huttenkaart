// Stap 6 van de Alpen-pipeline: het hut-tot-hut-netwerk per moeilijkheidsprofiel, vooraf berekend.
//   node tools/alpen/netwerk.mjs [--werkers 4] [--tegels x25y11,...]
// Per hut een begrensde Dijkstra (max. MAX_UUR) op de samengevoegde buurtegels (3×3) en per gevonden hut of
// toegangspunt één verbinding met: uren (DIN 33466/DAV per deelstuk, ferrata-tempo naar graad), km, ↑, ↓,
// zwaarste T-graad, zwaarste ferrata-graad, ferrata-meters, gletsjermeters, ladders, hoogste punt, en of de
// route langs een andere hut loopt (`via`, voor een leesbare kaartlaag: alleen via = 0 tekenen).
// Uitvoer: public/data/alpen/n/<profiel>/<tegel>.json (verbindingen van hutten in die tegel) + samenvatting.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fork } from 'node:child_process'
import { cpus } from 'node:os'
import { Graaf, dijkstra, kostenVoor, padNaar } from '../../public/js/graaf.js'
import { padLijn, padStats } from '../../public/js/etappe.js'
import { voegTegelsSamen } from '../../public/js/tegels.js'
import { vereenvoudig } from '../../public/js/geo.js'
import { leesTegelNaam, tegelNaam, UIT } from './gemeen.mjs'

export const PROFIELEN = {
  'wandel-t3': { modus: 'wandel', maxFerrata: null, maxSac: 3 },
  'wandel-t4': { modus: 'wandel', maxFerrata: null, maxSac: 4 },
  'wandel-t5': { modus: 'wandel', maxFerrata: null, maxSac: 5 },
  'ferrata-b': { modus: 'combi', maxFerrata: 2, maxSac: 4 },
  'ferrata-c': { modus: 'combi', maxFerrata: 3, maxSac: 4 },
  'ferrata-d': { modus: 'combi', maxFerrata: 4, maxSac: 5 },
  'ferrata-f': { modus: 'combi', maxFerrata: 6, maxSac: 6 },
  'alpien-c': { modus: 'combi', maxFerrata: 3, maxSac: 5, gletsjer: true },
}
const BASIS = { onbekendFerrata: 'nee', gletsjer: false, wegen: true, ferrataVoorkeur: 1, tempo: 1 }
const MAX_UUR = 10
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null }

const r1 = (v) => Math.round(v * 10) / 10

async function werker(centra) {
  const hutJ = JSON.parse(await readFile(join(UIT, 'hutten.json'), 'utf8')).hutten.filter((h) => h.g)
  const beschikbaar = new Set((await readdir(join(UIT, 't'))).map((f) => f.slice(0, -5)))
  const cache = new Map()
  const tegel = async (n) => {
    if (cache.has(n)) { const v = cache.get(n); cache.delete(n); cache.set(n, v); return v }
    const v = JSON.parse(await readFile(join(UIT, 't', `${n}.json`), 'utf8'))
    cache.set(n, v)
    while (cache.size > 30) cache.delete(cache.keys().next().value)
    return v
  }
  const punten = new Map()
  for (const n of centra) {
    const pad = join(UIT, 'p', `${n}.json`)
    if (existsSync(pad)) punten.set(n, JSON.parse(await readFile(pad, 'utf8')))
  }
  for (const centrum of centra) {
    const t0 = Date.now()
    const [cx, cy] = leesTegelNaam(centrum)
    const buren = []
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const n = tegelNaam(cx + dx, cy + dy); if (beschikbaar.has(n)) buren.push(n) }
    const g = new Graaf(voegTegelsSamen(await Promise.all(buren.map(tegel))))
    const inBuurt = hutJ.filter((h) => buren.includes(h.gt)).map((h) => ({ h, n: g.knoopBij(h.g) })).filter((x) => x.n >= 0)
    const vanHier = inBuurt.filter((x) => x.h.gt === centrum)
    const hutKnoop = new Uint8Array(g.n)
    for (const x of inBuurt) hutKnoop[x.n] = 1
    const toegang = (punten.get(centrum)?.toegang || []).concat(...buren.filter((b) => b !== centrum).map(() => []))
    const toegangK = []
    for (const b of buren) {
      const pad = join(UIT, 'p', `${b}.json`)
      const pj = punten.get(b) ?? (existsSync(pad) ? JSON.parse(await readFile(pad, 'utf8')) : null)
      if (pj) punten.set(b, pj)
      for (const t of pj?.toegang || []) { const n = g.knoopBij(t.g); if (n >= 0) toegangK.push({ t, n }) }
    }
    void toegang
    const uit = {}
    for (const [naam, pr] of Object.entries(PROFIELEN)) {
      const p = { ...BASIS, ...pr }
      const kosten = kostenVoor(g, p)
      const lijst = []
      for (const a of vanHier) {
        const r = dijkstra(g, kosten, [{ n: a.n }], { max: MAX_UUR * 1.2 })
        const maak = (doelN, extraM) => {
          const codes = padNaar(g, r.prev, doelN)
          const s = padStats(g, codes, p, { extraM })
          if (s.uren > MAX_UUR) return null
          let via = 0
          for (const c of codes) if (hutKnoop[g.naar(c)] && g.naar(c) !== doelN) via++
          // Lijn alleen voor directe verbindingen (niet langs een andere hut): die tekent de kaartlaag.
          const lijn = via === 0 ? vereenvoudig(padLijn(g, codes), 60).map((q) => [+q[0].toFixed(4), +q[1].toFixed(4)]) : undefined
          return { u: r1(s.uren), km: r1(s.afstand / 1000), op: s.op, af: s.af, sac: s.maxSac, f: s.maxFerrata, fm: Math.round(s.ferrataM), fo: s.ferrataOnbekend ? 1 : 0, gl: s.gletsjerM, ld: s.ladders, top: s.hoogste, via, lijn }
        }
        for (const b of inBuurt) {
          if (b === a || !Number.isFinite(r.dist[b.n])) continue
          const v = maak(b.n, (a.h.gd || 0) + (b.h.gd || 0))
          if (v) lijst.push({ a: a.h.id, b: b.h.id, ...v })
        }
        // Naar toegangspunten (afdalen naar de auto/bus/lift): per soort de 4 snelste
        const perSoort = {}
        for (const t of toegangK) {
          if (!Number.isFinite(r.dist[t.n])) continue
          ;(perSoort[t.t.soort] ??= []).push(t)
        }
        for (const [, ts] of Object.entries(perSoort)) {
          ts.sort((x, y) => r.dist[x.n] - r.dist[y.n])
          for (const t of ts.slice(0, 4)) {
            const v = maak(t.n, (a.h.gd || 0) + (t.t.gd || 0))
            if (v) { delete v.lijn; lijst.push({ a: a.h.id, b: t.t.id, toegang: t.t.soort, ...v }) }
          }
        }
      }
      uit[naam] = lijst
    }
    for (const [naam, lijst] of Object.entries(uit)) {
      await mkdir(join(UIT, 'n', naam), { recursive: true })
      await writeFile(join(UIT, 'n', naam, `${centrum}.json`), JSON.stringify({ v: 2, profiel: naam, tegel: centrum, verbindingen: lijst }))
    }
    console.log(`${centrum}: ${vanHier.length} hutten, ${Object.values(uit).reduce((s, l) => s + l.length, 0)} verbindingen, ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  }
}

if (process.argv.includes('--werker')) {
  await werker(JSON.parse(process.argv[process.argv.indexOf('--werker') + 1]))
} else {
  const hutJ = JSON.parse(await readFile(join(UIT, 'hutten.json'), 'utf8')).hutten
  let centra = [...new Set(hutJ.filter((h) => h.g).map((h) => h.gt))].sort()
  if (arg('--tegels')) centra = centra.filter((c) => arg('--tegels').split(',').includes(c))
  const n = Math.max(1, Math.min(Number(arg('--werkers') || cpus().length), centra.length))
  console.log(`${centra.length} tegels met hutten, ${n} werkers, ${Object.keys(PROFIELEN).length} profielen`)
  const delen = Array.from({ length: n }, (_, i) => centra.filter((_, j) => j % n === i))
  await Promise.all(delen.map((d) => new Promise((ok, fout) => {
    const p = fork(import.meta.filename, ['--werker', JSON.stringify(d)], { execArgv: ['--max-old-space-size=3500'] })
    p.on('exit', (c) => (c === 0 ? ok() : fout(new Error(`werker stopte met ${c}`))))
  })))
  // Samenvatting per profiel
  const samen = {}
  for (const naam of Object.keys(PROFIELEN)) {
    const map = join(UIT, 'n', naam)
    if (!existsSync(map)) continue
    let v = 0
    for (const f of await readdir(map)) v += JSON.parse(await readFile(join(map, f), 'utf8')).verbindingen.length
    samen[naam] = { verbindingen: v, profiel: { ...BASIS, ...PROFIELEN[naam] } }
  }
  await writeFile(join(UIT, 'n', 'profielen.json'), JSON.stringify({ v: 2, maxUur: MAX_UUR, profielen: samen }))
  console.log(JSON.stringify(samen))
}
