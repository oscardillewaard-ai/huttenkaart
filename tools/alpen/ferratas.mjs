// Stap 3 van de Alpen-pipeline: via ferrata's samenstellen uit losse OSM-ways.
//   node tools/alpen/ferratas.mjs
// Een ferrata in OSM is vaak een reeks ways (per stuk een eigen graad, soms zonder graad), en staat als
// `highway=via_ferrata` óf als `highway=path` + `via_ferrata_scale` (beide meegenomen, zie onderzoek).
// Samenvoegen zoals de XCTrails-Klettersteigkarte: ways die een knoop delen en dezelfde naam hebben (of één
// van beide zonder naam), plus alle leden van een route=via_ferrata-relatie.
//
// Graad: per way het origineel (`via_ferrata_scale`), genormaliseerd met graad.js (0–6 ≈ Schall: 1=A … 6=F).
// Een way zonder graad blijft in de graaf "onbekend" (regel in CLAUDE.md). Wel bewaren we per way de graad die
// de rest van dezelfde ferrata heeft (`afgeleid`); de router gebruikt die alleen als je dat zelf aanzet.
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { createReadStream, existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { afstand } from '../../public/js/geo.js'
import { ferrataRang } from '../../public/js/graad.js'
import { ndjson, TMP } from './gemeen.mjs'
import { eenrichting, isFerrataWeg, looptJa } from './tegelgraaf.mjs'
import { naamSleutel } from './indeling.mjs'

async function main() {
  const wegen = new Map()
  // Alleen voor een extractie van vóór v3.1: eenrichtingstags uit eenrichting.py
  const extraTags = existsSync(join(TMP, 'eenrichting.json')) ? JSON.parse(await readFile(join(TMP, 'eenrichting.json'), 'utf8')) : {}
  const map = join(TMP, 'wegen')
  for (const f of await readdir(map)) {
    const rl = createInterface({ input: createReadStream(join(map, f), 'utf8'), crlfDelay: Infinity })
    for await (const regel of rl) {
      if (!regel.includes('via_ferrata')) continue
      const w = JSON.parse(regel)
      if (wegen.has(w.id) || !isFerrataWeg(w.t) || !looptJa(w.t)) continue
      const x = extraTags[w.id]
      if (x) Object.assign(w.t, x)
      wegen.set(w.id, w)
    }
  }
  console.log(`  ${wegen.size} ferrata-ways`)

  // Union-find over way-id's
  const ouder = new Map([...wegen.keys()].map((k) => [k, k]))
  const vind = (a) => { while (ouder.get(a) !== a) { ouder.set(a, ouder.get(ouder.get(a))); a = ouder.get(a) } return a }
  const verbind = (a, b) => { const ra = vind(a); const rb = vind(b); if (ra !== rb) ouder.set(ra, rb) }
  const perKnoop = new Map()
  for (const w of wegen.values()) for (const n of w.nd) { const l = perKnoop.get(n); if (l) l.push(w.id); else perKnoop.set(n, [w.id]) }
  const naam = (w) => (w.t.name || '').trim().toLowerCase()
  for (const ids of perKnoop.values()) {
    for (let i = 1; i < ids.length; i++) {
      const a = wegen.get(ids[0])
      const b = wegen.get(ids[i])
      if (!naam(a) || !naam(b) || naam(a) === naam(b)) verbind(a.id, b.id)
    }
  }
  const relVan = new Map()
  for await (const r of ndjson(join(TMP, 'ferratarelaties.ndjson'))) {
    const leden = r.wegen.filter((id) => wegen.has(id))
    for (let i = 1; i < leden.length; i++) verbind(leden[0], leden[i])
    for (const id of leden) relVan.set(id, r)
  }

  // Tweede ronde: stukken van dezelfde ferrata die elkaar niet raken maar dezelfde (genormaliseerde) naam
  // hebben en dicht bij elkaar liggen (≤ 400 m), bijv. "Via Ferrata Laurenzi" en "Laurenzi-Klettersteig".
  const kern = (n) => naamSleutel(String(n || '').replace(/via\s+ferrata|klettersteig|ferrata|sentiero attrezzato|percorso attrezzato|\bvia\b|\bk[sS]\b/gi, ' '))
  const voorlopig = new Map()
  for (const id of wegen.keys()) { const r = vind(id); const g = voorlopig.get(r); if (g) g.push(id); else voorlopig.set(r, [id]) }
  const info = [...voorlopig.entries()].map(([r, ids]) => {
    const ws = ids.map((id) => wegen.get(id))
    const nm = ws.map((w) => kern(w.t.name)).filter(Boolean)
    const pts = ws.flatMap((w) => [[w.x[0] / 1e7, w.y[0] / 1e7], [w.x.at(-1) / 1e7, w.y.at(-1) / 1e7]])
    return { r, namen: new Set(nm), pts }
  }).filter((x) => x.namen.size)
  for (let i = 0; i < info.length; i++) for (let j = i + 1; j < info.length; j++) {
    const a = info[i]
    const b = info[j]
    if (Math.abs(a.pts[0][0] - b.pts[0][0]) > 0.05 || Math.abs(a.pts[0][1] - b.pts[0][1]) > 0.05) continue
    const zelfde = [...a.namen].some((x) => [...b.namen].some((y) => x.length > 3 && (x === y || x.includes(y) || y.includes(x))))
    if (!zelfde) continue
    const dicht = a.pts.some((p) => b.pts.some((q) => afstand(p, q) <= 400))
    if (dicht) verbind(a.r, b.r)
  }

  // Groepen → ferrata's
  const groepen = new Map()
  for (const id of wegen.keys()) { const r = vind(id); const g = groepen.get(r); if (g) g.push(id); else groepen.set(r, [id]) }
  const ferratas = []
  const vanWeg = {}
  for (const ids of groepen.values()) {
    const ws = ids.map((id) => wegen.get(id))
    const rel = ws.map((w) => relVan.get(w.id)).find(Boolean)
    const namen = new Map()
    for (const w of ws) if (w.t.name) namen.set(w.t.name, (namen.get(w.t.name) || 0) + 1)
    const naamF = rel?.tags.name || [...namen.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null
    const origineel = [...new Set(ws.map((w) => w.t.via_ferrata_scale).filter((v) => v != null))]
    const rangen = ws.map((w) => ferrataRang(w.t.via_ferrata_scale))
    const bekend = rangen.filter((r) => r != null)
    const rang = bekend.length ? Math.max(...bekend) : null
    let lengte = 0
    let w0 = 180, s0 = 90, e0 = -180, n0 = -90
    const graad = new Map()
    for (const w of ws) {
      for (let i = 0; i < w.x.length; i++) {
        const lon = w.x[i] / 1e7
        const lat = w.y[i] / 1e7
        if (lon < w0) w0 = lon; if (lon > e0) e0 = lon; if (lat < s0) s0 = lat; if (lat > n0) n0 = lat
        if (i) lengte += afstand([w.x[i - 1] / 1e7, w.y[i - 1] / 1e7], [lon, lat])
      }
      for (const n of [w.nd[0], w.nd.at(-1)]) graad.set(n, (graad.get(n) || 0) + 1)
    }
    // Uiteinden: knopen die maar één keer als uiteinde voorkomen (instap/uitstap; welke welke is volgt uit de hoogte)
    const uiteinden = []
    for (const w of ws) for (const [i, n] of [[0, w.nd[0]], [w.nd.length - 1, w.nd.at(-1)]]) if (graad.get(n) === 1) uiteinden.push([+(w.x[i] / 1e7).toFixed(6), +(w.y[i] / 1e7).toFixed(6)])
    const id = ferratas.length
    ferratas.push({
      i: id,
      naam: naamF,
      origineel, // de graad zoals hij in OSM staat, per stuk (bijv. ["3", "2+"]); niet omgerekend
      rang, // genormaliseerd 0–6 (A=1 … F=6), zwaarste bekende stuk; null = onbekend
      onbekendM: Math.round(ws.filter((w, k) => rangen[k] == null).reduce((s, w) => s + w.x.slice(1).reduce((t, x, i) => t + afstand([w.x[i] / 1e7, w.y[i] / 1e7], [x / 1e7, w.y[i + 1] / 1e7]), 0), 0)),
      lengte: Math.round(lengte),
      bbox: [+w0.toFixed(5), +s0.toFixed(5), +e0.toFixed(5), +n0.toFixed(5)],
      uiteinden,
      eenrichting: ws.some((w) => eenrichting(w.t) !== 0), // (een deel) alleen in één richting toegestaan, meestal omhoog
      relatie: rel?.id || null,
      wikidata: rel?.tags.wikidata || ws.find((w) => w.t.wikidata)?.t.wikidata || null,
      web: rel?.tags.website || null,
      wegen: ids,
    })
    ws.forEach((w, k) => { vanWeg[w.id] = { i: id, rang: rangen[k], afgeleid: rangen[k] == null && rang != null ? rang : null } })
  }
  await writeFile(join(TMP, 'ferratas-ruw.json'), JSON.stringify({ ferratas, vanWeg }))
  console.log(`  ${ferratas.length} ferrata's; ${ferratas.filter((f) => f.rang == null).length} zonder graad; ${ferratas.filter((f) => f.onbekendM > 0 && f.rang != null).length} deels zonder graad`)
}

await main()
