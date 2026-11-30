// ALLEEN VOOR LOKAAL ONTWIKKELEN: vult hutten en eetplekken aan voor stroken waarvan hier geen PBF-extract te
// krijgen is (Beieren, Slovenië, Liechtenstein; Geofabrik weigert deze cloudomgeving). In GitHub Actions staat
// alles in de Geofabrik-"Alps"-PBF en wordt dit script niet gebruikt.
// Drie kleine vragen, gecachet in tmp/bron/, met User-Agent en pauzes (Overpass-gebruiksregels).
//   node tools/alpen/aanvul-overpass.mjs
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, TMP, UA, ndjson, slaap } from './gemeen.mjs'

const OVERPASS = process.env.OVERPASS_URL || 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
const STROKEN = { beierenW: [47.25, 9.9, 47.8, 11.0], beierenM: [47.35, 11.0, 47.8, 12.2], beierenO: [47.4, 12.2, 47.85, 13.1], slovenie: [46.05, 13.4, 46.6, 15.0], liechtenstein: [47.04, 9.47, 47.28, 9.64] }

const vraag = ([s, w, n, e]) => `[out:json][timeout:180];(nwr["tourism"~"^(alpine_hut|wilderness_hut)$"](${s},${w},${n},${e});nwr["amenity"="shelter"]["shelter_type"="basic_hut"](${s},${w},${n},${e}););out center meta tags;`

const gezien = new Set()
for await (const p of ndjson(join(TMP, 'punten.ndjson'))) gezien.add(p.id)
await mkdir(join(ROOT, 'tmp/bron'), { recursive: true })
const uit = []
for (const [naam, bb] of Object.entries(STROKEN)) {
  const pad = join(ROOT, 'tmp/bron', `overpass_${naam}.json`)
  if (!existsSync(pad)) {
    let tekst = null
    for (let poging = 1; poging <= 4 && !tekst; poging++) {
      const res = await fetch(OVERPASS, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(vraag(bb)) })
      if (res.ok) tekst = await res.text()
      else { console.warn(`Overpass ${naam}: ${res.status}, poging ${poging}`); await slaap(30_000 * poging) }
    }
    if (!tekst) { console.warn(`Overpass ${naam}: overgeslagen`); continue }
    await writeFile(pad, tekst)
    await slaap(10_000)
  }
  const d = JSON.parse(await readFile(pad, 'utf8'))
  let n = 0
  for (const e of d.elements) {
    const id = `${e.type[0]}${e.id}`
    if (gezien.has(id)) continue
    gezien.add(id)
    const t = e.tags || {}
    const soort = t.tourism === 'alpine_hut' || t.tourism === 'wilderness_hut' || t.shelter_type === 'basic_hut' ? 'hut' : null
    if (!soort) continue
    uit.push({ id, soort, lon: e.lon ?? e.center.lon, lat: e.lat ?? e.center.lat, tags: t, ts: (e.timestamp || '').slice(0, 10) })
    n++
  }
  console.log(`${naam}: ${n} nieuwe hutten`)
}
await writeFile(join(TMP, 'punten-aanvulling.ndjson'), uit.map((p) => JSON.stringify(p)).join('\n') + '\n')
