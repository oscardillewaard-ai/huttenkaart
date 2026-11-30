// Bootstrap-data: een klein, vast deel van de Alpen-data in git (data/bootstrap/alpen/), zodat de tests en een eerste
// deploy werken zonder de maandelijkse release (die is ~600 MB en staat niet in git).
//   node tools/alpen/bootstrap.mjs maak      uit een volledige build in public/data/alpen → data/bootstrap/alpen
//   node tools/alpen/bootstrap.mjs zet       data/bootstrap/alpen → public/data/alpen (alleen als daar nog niets staat)
// Inhoud: alle hutten, ferrata's en liften van de hele Alpen, plus graaf-, punt- en netwerktegels rond de
// Rosengarten en de Dachstein (de gebieden uit de KLAAR-test). index.json noemt alleen de meegeleverde tegels.
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, UIT } from './gemeen.mjs'

const BOOT = join(ROOT, 'data/bootstrap/alpen')
const TEGELS = []
for (let x = 25; x <= 27; x++) for (let y = 10; y <= 12; y++) TEGELS.push(`x${x}y${y}`) // Rosengarten
for (let x = 33; x <= 35; x++) for (let y = 15; y <= 16; y++) TEGELS.push(`x${x}y${y}`) // Dachstein

const actie = process.argv[2]
if (actie === 'maak') {
  await rm(BOOT, { recursive: true, force: true })
  await mkdir(BOOT, { recursive: true })
  for (const f of ['hutten.json', 'ferratas.json', 'liften.json', 'rapport.json']) await cp(join(UIT, f), join(BOOT, f))
  for (const map of ['t', 'p']) {
    await mkdir(join(BOOT, map), { recursive: true })
    for (const t of TEGELS) if (existsSync(join(UIT, map, `${t}.json`))) await cp(join(UIT, map, `${t}.json`), join(BOOT, map, `${t}.json`))
  }
  for (const prof of await readdir(join(UIT, 'nk'))) {
    await mkdir(join(BOOT, 'nk', prof), { recursive: true })
    for (const t of TEGELS) if (existsSync(join(UIT, 'nk', prof, `${t}.json`))) await cp(join(UIT, 'nk', prof, `${t}.json`), join(BOOT, 'nk', prof, `${t}.json`))
  }
  await writeFile(join(BOOT, 'LICENTIE.md'), '# Licentie van deze data\n\nAfgeleid van OpenStreetMap: © OpenStreetMap-bijdragers, Open Database License (ODbL) 1.0\n(https://www.openstreetmap.org/copyright). Aangevuld met Wikidata (CC0) en hoogtes uit AWS Terrain Tiles.\nDe code van Huttenkaart valt onder de MIT-licentie (zie LICENSE in de hoofdmap).\n')
  const index = JSON.parse(await readFile(join(UIT, 'index.json'), 'utf8'))
  index.tegels = TEGELS.filter((t) => existsSync(join(UIT, 't', `${t}.json`)))
  index.bootstrap = true
  await writeFile(join(BOOT, 'index.json'), JSON.stringify(index))
  console.log(`bootstrap: ${index.tegels.length} tegels`)
} else if (actie === 'zet') {
  if (existsSync(join(UIT, 'index.json'))) { console.log('public/data/alpen bestaat al; niets gedaan'); process.exit(0) }
  await mkdir(UIT, { recursive: true })
  await cp(BOOT, UIT, { recursive: true })
  console.log('bootstrap-data neergezet in public/data/alpen')
} else {
  console.log('gebruik: node tools/alpen/bootstrap.mjs maak|zet')
  process.exit(1)
}
