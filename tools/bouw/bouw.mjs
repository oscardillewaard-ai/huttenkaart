// Bouwt een gebiedspakket in public/data/<id>/ uit data/regios.json.
//   node tools/bouw/bouw.mjs rosengarten dachstein      (of zonder namen: alles)
// Elke bron wordt in tmp/bron/ gecachet. Overpass-adres: OVERPASS_URL.
// Uitvoer: meta.json, huts.json, graph.json, poi.json (formaat: docs/DATA.md).
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afstand } from '../../public/js/geo.js'
import { BRON_DIR, haalJson, overpass, vraagHutten, vragenPoi, vraagWegen } from './bronnen.mjs'
import { Dem } from './dem.mjs'
import { bouwGraaf } from './graaf.mjs'
import { osmHut, voegHuttenSamen, wikidataMap } from './hutten.mjs'

const ROOT = join(import.meta.dirname, '../..')
const regios = JSON.parse(await readFile(join(ROOT, 'data/regios.json'), 'utf8'))
const gevraagd = process.argv.slice(2)
const lijst = gevraagd.length ? regios.filter((r) => gevraagd.includes(r.id)) : regios
if (!lijst.length) throw new Error('Onbekend gebied. Kies uit: ' + regios.map((r) => r.id).join(', '))

const datumVan = async (naam) => (await stat(join(BRON_DIR, `${naam}.json`)).catch(() => null))?.mtime.toISOString().slice(0, 10) ?? null
const vandaag = new Date().toISOString().slice(0, 10)

function sparqlBox(b) {
  return `SELECT ?i ?l ?c ?ele ?cap ?ownL ?web WHERE {
  SERVICE wikibase:box { ?i wdt:P625 ?c . bd:serviceParam wikibase:cornerSouthWest "Point(${b[0]} ${b[1]})"^^geo:wktLiteral ; wikibase:cornerNorthEast "Point(${b[2]} ${b[3]})"^^geo:wktLiteral }
  ?i wdt:P31/wdt:P279* wd:Q182676 .
  OPTIONAL { ?i wdt:P2044 ?ele } OPTIONAL { ?i wdt:P1083 ?cap } OPTIONAL { ?i wdt:P856 ?web }
  OPTIONAL { ?i wdt:P127 ?own } OPTIONAL { ?i wdt:P137 ?op }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "de,it,en,nl". ?i rdfs:label ?l . ?own rdfs:label ?ownL }
} LIMIT 500`
}
function sparqlQids(qids) {
  return `SELECT ?i ?l ?c ?ele ?cap ?ownL ?web WHERE {
  VALUES ?i { ${qids.map((q) => 'wd:' + q).join(' ')} }
  OPTIONAL { ?i wdt:P625 ?c } OPTIONAL { ?i wdt:P2044 ?ele } OPTIONAL { ?i wdt:P1083 ?cap } OPTIONAL { ?i wdt:P856 ?web } OPTIONAL { ?i wdt:P127 ?own }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "de,it,en,nl". ?i rdfs:label ?l . ?own rdfs:label ?ownL }
}`
}
const wdUrl = (q) => 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q)

const POI_SOORT = (t) => {
  if (t.natural === 'peak') return 'top'
  if (t.natural === 'saddle' || t.mountain_pass === 'yes') return 'pas'
  if (t.aerialway === 'station') return 'lift'
  if (t.highway === 'bus_stop' || t.railway) return 'ov'
  if (t.amenity === 'parking') return 'parkeer'
  if (t.place) return 'dorp'
  return null
}

await mkdir(join(ROOT, 'public/data'), { recursive: true })
await writeFile(join(ROOT, 'public/data/regios.json'), JSON.stringify(regios, null, 2))

for (const regio of lijst) {
  console.log(`\n=== ${regio.id} ===`)
  const b = regio.bbox
  const dem = new Dem()
  console.log(' hoogtetegels:', await dem.laad(b))

  console.log(' OSM-wegen …')
  const wegen = await overpass(`${regio.id}_wegen`, vraagWegen(b))
  console.log(' OSM-hutten en POI …')
  const huttenRaw = await overpass(`${regio.id}_hutten`, vraagHutten(b))
  const poiRaw = { elements: [] }
  for (const [deel, vraag] of Object.entries(vragenPoi(b))) poiRaw.elements.push(...(await overpass(`${regio.id}_poi_${deel}`, vraag)).elements)

  const osm = huttenRaw.elements.map((e) => osmHut(e, (lon, lat) => dem.hoogte(lon, lat))).filter(Boolean)

  console.log(' Wikidata …')
  const wdBox = await haalJson(`${regio.id}_wd`, wdUrl(sparqlBox(b)))
  const qids = [...new Set(osm.map((h) => h.wikidata).filter((q) => /^Q\d+$/.test(q || '')))]
  const wdQ = qids.length ? await haalJson(`${regio.id}_wdq`, wdUrl(sparqlQids(qids))) : { results: { bindings: [] } }
  const wd = wikidataMap([...wdBox.results.bindings, ...wdQ.results.bindings])
  console.log(' refuges.info …')
  const rf = await haalJson(`${regio.id}_rf`, `https://www.refuges.info/api/bbox?bbox=${b.join(',')}&type_points=all&nb_points=all&format=geojson`)

  const datums = { osm: await datumVan(`${regio.id}_hutten`), wd: await datumVan(`${regio.id}_wd`), rf: await datumVan(`${regio.id}_rf`) }
  const huts = voegHuttenSamen({ osm, wd, refuges: rf.features || [], datums, dem })

  // POI
  const poi = []
  const liften = []
  for (const e of poiRaw.elements) {
    const t = e.tags || {}
    if (e.type === 'way' && t.aerialway) {
      if (e.geometry) liften.push({ naam: t.name || '', soort: t.aerialway, lijn: e.geometry.map((g) => [+g.lon.toFixed(5), +g.lat.toFixed(5)]) })
      continue
    }
    const soort = POI_SOORT(t)
    const lat = e.lat ?? e.center?.lat
    const lon = e.lon ?? e.center?.lon
    if (!soort || lat == null) continue
    if (!t.name && soort !== 'lift') continue
    poi.push({ id: `${e.type[0]}${e.id}`, soort, naam: t.name || t['aerialway:station'] || 'Station', lon: +lon.toFixed(5), lat: +lat.toFixed(5), hoogte: t.ele ? Math.round(Number(String(t.ele).replace(',', '.'))) || null : null })
  }

  // Parkeerplaatsen: veel namen zijn straatnamen; houd ze, maar ontdubbel binnen 80 m.
  const uniek = []
  for (const p of poi) {
    if (['parkeer', 'ov'].includes(p.soort) && uniek.some((q) => q.soort === p.soort && q.naam === p.naam && afstand([q.lon, q.lat], [p.lon, p.lat]) < 80)) continue
    uniek.push(p)
  }

  // Graaf met snap voor hutten en bruikbare start-/eindpunten
  const snapPunten = [
    ...huts.map((h) => ({ id: h.id, lon: h.lon, lat: h.lat, straal: 300 })),
    ...uniek.filter((p) => ['lift', 'ov', 'parkeer', 'dorp'].includes(p.soort)).map((p) => ({ id: p.id, lon: p.lon, lat: p.lat, straal: p.soort === 'dorp' ? 700 : 350, vermijd: ['weg'] })),
  ]
  console.log(' graaf bouwen …')
  const { graaf, snap, stats } = bouwGraaf({ elementen: wegen.elements, dem, snapPunten })
  console.log(' ', JSON.stringify(stats))

  for (const h of huts) {
    const s = snap.get(h.id)
    if (s) { h.n = s.n; h.nd = s.d }
  }
  for (const p of uniek) {
    const s = snap.get(p.id)
    if (s) { p.n = s.n; p.nd = s.d }
  }
  const hutVerlies = huts.filter((h) => h.n == null)
  if (hutVerlies.length) console.log(`  ${hutVerlies.length} hutten zonder pad in de buurt (blijven op de kaart, niet te plannen):`, hutVerlies.slice(0, 6).map((h) => h.naam).join(', '))

  const dir = join(ROOT, 'public/data', regio.id)
  await mkdir(dir, { recursive: true })
  const schrijf = (naam, data) => writeFile(join(dir, naam), JSON.stringify(data))
  const bron = (naam, licentie, url, datum) => ({ naam, licentie, url, datum })
  await schrijf('graph.json', { v: 1, bbox: b, ...graaf })
  await schrijf('huts.json', { v: 1, huts })
  await schrijf('poi.json', { v: 1, poi: uniek, liften })
  await schrijf('meta.json', {
    v: 1,
    id: regio.id,
    naam: regio.naam,
    subtitel: regio.subtitel,
    bbox: b,
    gebouwd: vandaag,
    bronnen: [
      bron('OpenStreetMap (Overpass)', 'ODbL 1.0, © OpenStreetMap-bijdragers', 'https://www.openstreetmap.org/copyright', datums.osm),
      bron('Wikidata', 'CC0', 'https://www.wikidata.org', datums.wd),
      bron('refuges.info', 'CC BY-SA 2.0', 'https://www.refuges.info', datums.rf),
      bron('AWS Terrain Tiles (Terrarium)', 'open data; SRTM, EU-DEM e.a.', 'https://registry.opendata.aws/terrain-tiles/', vandaag),
    ],
    tellingen: {
      hutten: huts.length,
      bemand: huts.filter((h) => h.soort === 'bemand').length,
      ferrataBogen: graaf.edges.f.filter((f) => f).length,
      bogen: graaf.edges.l.length,
      knopen: graaf.nodes.x.length,
      poi: uniek.length,
    },
  })
  console.log(' klaar:', JSON.stringify((await readFile(join(dir, 'meta.json'), 'utf8').then(JSON.parse)).tellingen))
}
