// Validatie tegen bewegwijzerde routes (OSM route=hiking-relaties: GR 5, Via Alpina, Höhenwege, Alte Vie …; dezelfde
// routes die Waymarked Trails toont). Per route: hutten binnen 150 m van de route, in routevolgorde; per opeenvolgend
// paar mijn route berekenen en meten welk deel binnen 40 m van de officiële route ligt.
//   node tools/valideer/relaties.mjs [--filter "Via Alpina|GR 5"] [--max 40] [--json uit.json] [--md uit.md]
// Een lage overlap is niet altijd fout (een kortere variant mag), maar wel iets om na te kijken.
import { createReadStream, existsSync } from 'node:fs'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { AlpenData, bboxRond } from '../../public/js/data.js'
import { boogToegestaan, dijkstra, kostenVoor, padNaar, richtingToegestaan, STANDAARD_PROFIEL } from '../../public/js/graaf.js'
import { padStats, routeVia } from '../../public/js/etappe.js'
import { afstand, opLijnstuk, Raster } from '../../public/js/geo.js'

const ROOT = join(import.meta.dirname, '../..')
const TMP = join(ROOT, 'tmp/alpen')
const arg = (n, d = null) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d }
const FILTER = new RegExp(arg('--filter', 'Via Alpina|^GR ?5\\b|Tour du Mont Blanc|Alta Via|H[öo]henweg|Adlerweg|Zentralalpenweg|Nordalpenweg|S[üu]dalpenweg|Dachstein'), 'i')

async function main() {
  const rel = JSON.parse(await readFile(join(TMP, 'relaties.json'), 'utf8')).filter((r) => FILTER.test(`${r.naam || ''} ${r.ref || ''}`))
  // Superrelaties (bijv. Via Alpina rood = keten van etapperelaties): leden-relaties samenvoegen
  const perId = new Map(JSON.parse(await readFile(join(TMP, 'relaties.json'), 'utf8')).map((r) => [r.id, r]))
  const wegenVan = (r, diepte = 0) => (diepte > 3 ? [] : [...r.wegen, ...r.sub.flatMap((s) => (perId.has(s) ? wegenVan(perId.get(s), diepte + 1) : []))])
  const routes = rel.map((r) => ({ ...r, alle: wegenVan(r) })).filter((r) => r.alle.length > 3).slice(0, Number(arg('--max', 60)))
  const nodig = new Set(routes.flatMap((r) => r.alle))
  console.log(`${routes.length} routes, ${nodig.size} ways nodig`)
  // Geometrie van de leden uit de extractie
  const geom = new Map()
  for (const f of await readdir(join(TMP, 'wegen'))) {
    const rl = createInterface({ input: createReadStream(join(TMP, 'wegen', f), 'utf8'), crlfDelay: Infinity })
    for await (const regel of rl) {
      const m = /^\{"id":(\d+)/.exec(regel)
      if (!m || !nodig.has(Number(m[1])) || geom.has(Number(m[1]))) continue
      const w = JSON.parse(regel)
      geom.set(w.id, w.x.map((x, i) => [x / 1e7, w.y[i] / 1e7]))
    }
  }
  const d = await new AlpenData(async (p) => JSON.parse(await readFile(join(ROOT, 'public/data/alpen', p), 'utf8'))).start()
  const bemand = d.hutten.filter((h) => h.g && h.bemand)
  const uit = []
  for (const r of routes) {
    const lijnen = r.alle.map((id) => geom.get(id)).filter(Boolean)
    if (lijnen.length < 3) continue
    const raster = new Raster(0.005)
    lijnen.forEach((l, li) => { for (let i = 1; i < l.length; i++) raster.voegToe((l[i - 1][0] + l[i][0]) / 2, (l[i - 1][1] + l[i][1]) / 2, [li, i]) })
    const dichtst = (p, straal) => {
      let beste = null
      for (const [li, i] of raster.dichtbij(p[0], p[1], (straal / 111000) * 2)) {
        const q = opLijnstuk(p, lijnen[li][i - 1], lijnen[li][i])
        if (q.d <= straal && (!beste || q.d < beste.d)) beste = { d: q.d, li, i, t: q.t }
      }
      return beste
    }
    // Hutten langs de route; per paar het officiële traject = kortste pad over alléén de bogen die op de route liggen.
    const [w, s, e, n] = lijnen.flat().reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [180, 90, -180, -90])
    const langs = bemand.filter((h) => h.lon >= w - 0.01 && h.lon <= e + 0.01 && h.lat >= s - 0.01 && h.lat <= n + 0.01 && dichtst([h.lon, h.lat], 200))
    const etappes = []
    const gedaan = new Set()
    for (const A of langs) {
      for (const B of langs) {
        if (A === B || gedaan.has(`${B.id}|${A.id}`)) continue
        const x = afstand([A.lon, A.lat], [B.lon, B.lat])
        if (x < 1500 || x > 15000) continue
        const { g } = await d.graafVoor(bboxRond((A.lon + B.lon) / 2, (A.lat + B.lat) / 2, x / 2000 + 8), { liften: false })
        // bogen op de route (≥ 80 % van de punten binnen 25 m)
        if (!g._opRoute || g._opRouteVan !== r.id) {
          g._opRoute = new Uint8Array(g.m)
          g._opRouteVan = r.id
          for (let b2 = 0; b2 < g.m; b2++) {
            const pts = g.punten(b2 * 2)
            let ok = 0
            for (const q of pts) if (dichtst(q, 25)) ok++
            if (ok >= pts.length * 0.8) g._opRoute[b2] = 1
          }
        }
        const na = g.knoopBij(A.g)
        const nb = g.knoopBij(B.g)
        // officieel traject: Dijkstra op lengte, alleen over route-bogen (+ het stukje van/naar de hut, ≤ 400 m)
        const kostRoute = new Float32Array(g.m * 2)
        for (let b2 = 0; b2 < g.m; b2++) kostRoute[b2 * 2] = kostRoute[b2 * 2 + 1] = g._opRoute[b2] ? g.E.l[b2] : g.E.l[b2] < 400 ? g.E.l[b2] * 3 : Infinity
        const off = dijkstra(g, kostRoute, [{ n: na }], { doelen: [nb] })
        if (!Number.isFinite(off.dist[nb])) continue
        const offCodes = padNaar(g, off.prev, nb)
        const offKm = offCodes.reduce((t, c) => t + g.E.l[c >> 1], 0) / 1000
        if (offKm > 20) continue
        // Betrouwbaar referentietraject? Minstens 80 % moet echt op route-bogen liggen.
        const opRouteKm = offCodes.reduce((t, c) => t + (g._opRoute[c >> 1] ? g.E.l[c >> 1] : 0), 0) / 1000
        if (opRouteKm < offKm * 0.8) continue
        // geen andere hut van de route ertussen (dan zijn A en B buren op de route)
        const tussen = new Set(langs.filter((h) => h !== A && h !== B).map((h) => g.knoopBij(h.g)))
        if (offCodes.slice(0, -1).some((c) => tussen.has(g.naar(c)))) continue
        gedaan.add(`${A.id}|${B.id}`)
        const W = { ...STANDAARD_PROFIEL, modus: 'wandel', maxFerrata: null, ferrataVoorkeur: 1 }
        const kand = [{ ...W, maxSac: 4 }, { ...W, maxSac: 6 }, { ...W, modus: 'combi', maxFerrata: 2, maxSac: 6 }]
          .map((p) => ({ p, r: routeVia(g, p, na, nb, []) })).filter((y) => y.r).map((y) => ({ ...y, s: padStats(g, y.r.codes, y.p) }))
        if (!kand.length) { etappes.push({ van: A.naam, naar: B.naam, fout: 'geen route', offKm }); continue }
        const snelste = Math.min(...kand.map((y) => y.s.uren))
        const kortste = Math.min(...kand.map((y) => y.s.afstand))
        const k2 = kand.find((y) => y.s.uren <= snelste * 1.3 && y.s.afstand <= kortste * 1.5)
        const offSet = new Set(offCodes.map((c) => c >> 1))
        const onsKm = k2.r.codes.reduce((t, c) => t + g.E.l[c >> 1], 0) / 1000
        const gedeeld = k2.r.codes.reduce((t, c) => t + (offSet.has(c >> 1) ? g.E.l[c >> 1] : 0), 0) / 1000
        // Optimaliteit: valt het officiële traject binnen een profiel, dan mag onze route (met dat profiel) nooit
        // duurder zijn dan het officiële traject. Anders vindt Dijkstra het optimum niet: een echte fout.
        let toegestaan = 0
        let suboptimaal = null
        for (const y of kand) {
          if (!offCodes.every((c) => boogToegestaan(g, c >> 1, y.p) && richtingToegestaan(g, c))) continue
          toegestaan++
          const k = kostenVoor(g, y.p)
          const kostOff = offCodes.reduce((t, c) => t + k[c], 0)
          const kostOns = y.r.codes.reduce((t, c) => t + k[c], 0)
          if (kostOns > kostOff * 1.001 + 1e-6) suboptimaal = { profiel: `T${y.p.maxSac}${y.p.modus === 'combi' ? ' ferrata' : ''}`, kostOns, kostOff }
        }
        const ovVan = (y) => { const km = y.r.codes.reduce((t, c) => t + g.E.l[c >> 1], 0); return km ? y.r.codes.reduce((t, c) => t + (offSet.has(c >> 1) ? g.E.l[c >> 1] : 0), 0) / km : 0 }
        const beste = kand.map((y) => ({ ov: ovVan(y), y })).sort((x2, y2) => y2.ov - x2.ov)[0]
        etappes.push({ officieelToegestaan: toegestaan, suboptimaal, overlapMax: beste.ov, profielMax: `${beste.y.p.modus === 'combi' ? 'ferrata B, ' : ''}T${beste.y.p.maxSac}`, van: A.naam, naar: B.naam, idA: A.id, idB: B.id, km: onsKm, offKm, uren: k2.s.uren, overlap: onsKm ? gedeeld / onsKm : 0, dekking: offKm ? gedeeld / offKm : 0, profiel: `${k2.p.modus === 'combi' ? 'ferrata B, ' : ''}T${k2.p.maxSac}` })
      }
    }
    const ov = etappes.filter((x) => x.overlap != null).map((x) => x.overlap).sort((a, b) => a - b)
    uit.push({ id: r.id, naam: r.naam || r.ref, network: r.network, etappes, mediaan: ov.length ? ov[ov.length >> 1] : null })
    console.log(`${(r.naam || r.ref || r.id).toString().slice(0, 50).padEnd(50)} ${etappes.length} etappes, mediaan overlap ${ov.length ? Math.round(ov[ov.length >> 1] * 100) : '–'} %`)
  }
  if (arg('--json')) await writeFile(arg('--json'), JSON.stringify(uit, null, 1))
  const alle = uit.flatMap((r) => r.etappes.filter((x) => x.overlap != null))
  const goed = alle.filter((x) => x.overlap >= 0.7).length
  const getoetst = alle.filter((x) => x.officieelToegestaan)
  console.log(`\noptimaliteit: ${getoetst.length} etappes waar het officiële traject binnen een profiel valt; ${getoetst.filter((x) => x.suboptimaal).length} keer is onze route duurder (fout)`)
  console.log(`\n${alle.length} etappes; ${goed} (${Math.round((100 * goed) / alle.length)} %) met ≥ 70 % overlap; mediaan ${Math.round(100 * alle.map((x) => x.overlap).sort((a, b) => a - b)[alle.length >> 1])} %`)
  if (arg('--md')) {
    const slecht = alle.filter((x) => x.overlap < 0.7).sort((a, b) => a.overlap - b.overlap)
    await writeFile(arg('--md'), [`${alle.length} etappes tussen hutten langs ${uit.length} bewegwijzerde routes; ${goed} (${Math.round((100 * goed) / alle.length)} %) liggen voor ≥ 70 % op de officiële route.`, '', '| Route | Hutten met ≥ 70 % / totaal | Mediaan overlap |', '|---|---:|---:|', ...uit.filter((r) => r.etappes.length).map((r) => `| ${r.naam} | ${r.etappes.filter((x) => x.overlap >= 0.7).length}/${r.etappes.length} | ${r.mediaan == null ? '–' : `${Math.round(r.mediaan * 100)} %`} |`), '', `Laagste overlap (na te kijken):`, '', '| Van → naar | Overlap | km ons / officieel | Profiel |', '|---|---:|---:|---|', ...slecht.slice(0, 25).map((x) => `| ${x.van} → ${x.naar} | ${Math.round(x.overlap * 100)} % | ${x.km.toFixed(1)} / ${x.offKm.toFixed(1)} | ${x.profiel} |`)].join('\n'))
  }
}

if (existsSync(join(TMP, 'relaties.json'))) await main()
else console.log('tmp/alpen/relaties.json ontbreekt: eerst python3 -I tools/valideer/relaties.py')
