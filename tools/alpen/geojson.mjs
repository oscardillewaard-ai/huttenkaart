// Stap 9: GeoJSON en attributie voor de release (naast PMTiles en de app-data).
//   node tools/alpen/geojson.mjs <uitmap>
// hutten.geojson en ferratas.geojson (punten: instap) en eten/toegang zijn per tegel al in p/ te vinden.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { UIT } from './gemeen.mjs'

const uit = process.argv[2] || join(UIT, '..', 'release')
await mkdir(uit, { recursive: true })
const fc = (features) => ({ type: 'FeatureCollection', features })
const pt = (lon, lat, props) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: props })
const { hutten } = JSON.parse(await readFile(join(UIT, 'hutten.json'), 'utf8'))
await writeFile(join(uit, 'hutten.geojson'), JSON.stringify(fc(hutten.map(({ lon, lat, g: _g, gd: _gd, gt: _gt, ...h }) => pt(lon, lat, h)))))
const { ferratas } = JSON.parse(await readFile(join(UIT, 'ferratas.json'), 'utf8'))
await writeFile(join(uit, 'ferratas.geojson'), JSON.stringify(fc(ferratas.filter((f) => f.instap).map((f) => pt(f.instap[0], f.instap[1], { ...f, instap: undefined })))))
await writeFile(join(uit, 'ATTRIBUTIE.md'), `# Bronnen en licenties van deze datarelease

- **OpenStreetMap** (hutten, paden, via ferrata's, liften, toppen, toegangspunten): © OpenStreetMap-bijdragers, Open Database License (ODbL) 1.0, https://www.openstreetmap.org/copyright. Afgeleide databases in deze release vallen onder de ODbL.
- **Wikidata** (aanvulling hoogte, capaciteit, eigenaar, club-ID's): CC0.
- **AWS Terrain Tiles / Terrarium** (hoogtes): open data; bronnen o.a. SRTM, EU-DEM, nationale modellen; https://registry.opendata.aws/terrain-tiles/.
- **Natural Earth** (landsgrenzen, alleen voor het compleetheidsrapport): publiek domein.
- refuges.info (CC BY-SA 2.0) is NIET in deze databestanden samengevoegd; alleen het refuges.info-id uit Wikidata/OSM staat erbij als link.

Gemaakt met Huttenkaart (github.com/oscardillewaard-ai/huttenkaart), tools/alpen/.
`)
console.log('geojson en attributie in', uit)
