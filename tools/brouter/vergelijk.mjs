// Vergelijkt BRouter (lokaal, zie tools/brouter/README.md) met de eigen router op dezelfde ferrata:
// van ingang naar uitgang; hoeveel van de route loopt over de échte OSM-ferrata?
//   BROUTER_URL=http://localhost:17777 node tools/brouter/vergelijk.mjs [aantal per gebied]
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Graaf, STANDAARD_PROFIEL } from '../../public/js/graaf.js'
import { ferrataGroepen, ferrataTrajecten } from '../../public/js/ontdek.js'
import { routeVia, padLijn } from '../../public/js/etappe.js'
import { afstand, opLijnstuk } from '../../public/js/geo.js'
import { ferrataLabel } from '../../public/js/graad.js'

const BR = process.env.BROUTER_URL || 'http://localhost:17777'
const N = Number(process.argv[2] || 4)
const DIR = join(import.meta.dirname, '../..')
const GEBIEDEN = [['rosengarten', 'osm-ferrata-rosengarten.json'], ['dachstein', 'osm-ferrata-dachstein.json']]

const BR_PROFIELEN = [
  ['hiking-mountain', 'profile=hiking-mountain'],
  ['shortest', 'profile=shortest'],
  ['huttenkaart (ferrata aan)', 'profile=huttenkaart'],
  ['huttenkaart (ferrata uit)', 'profile=huttenkaart&profile:allow_via_ferrata=0'],
]
const OWN = [
  ['eigen router combi C', { ...STANDAARD_PROFIEL, modus: 'combi', maxFerrata: 3 }],
  ['eigen router wandelen', { ...STANDAARD_PROFIEL, modus: 'wandel', maxFerrata: null }],
]

function aandeel(lijn, osm) {
  let totaal = 0
  let op = 0
  const dichtbij = (p) => {
    for (const l of osm) {
      for (let i = 0; i < l.length - 1; i++) {
        if (p[0] < Math.min(l[i][0], l[i + 1][0]) - 0.0003 || p[0] > Math.max(l[i][0], l[i + 1][0]) + 0.0003 || p[1] < Math.min(l[i][1], l[i + 1][1]) - 0.0003 || p[1] > Math.max(l[i][1], l[i + 1][1]) + 0.0003) continue
        if (opLijnstuk(p, l[i], l[i + 1]).d < 12) return true
      }
    }
    return false
  }
  for (let i = 1; i < lijn.length; i++) {
    const d = afstand(lijn[i - 1], lijn[i])
    totaal += d
    if (dichtbij(lijn[i])) op += d
  }
  return { totaal, op }
}

async function brouter(van, naar, query) {
  const url = `${BR}/brouter?lonlats=${van[0]},${van[1]}|${naar[0]},${naar[1]}&${query}&alternativeidx=0&format=geojson`
  const res = await fetch(url)
  const t = await res.text()
  if (!res.ok) return { fout: t.trim().slice(0, 60) }
  const f = JSON.parse(t).features[0]
  return { lijn: f.geometry.coordinates, uren: Number(f.properties['total-time']) / 3600 }
}

const rijen = []
for (const [id, fixtuur] of GEBIEDEN) {
  const g = new Graaf(JSON.parse(readFileSync(join(DIR, 'public/data', id, 'graph.json'), 'utf8')))
  const osm = JSON.parse(readFileSync(join(DIR, 'tests/fixtures', fixtuur), 'utf8')).elements.filter((e) => e.geometry?.length > 1).map((e) => e.geometry.map((q) => [q.lon, q.lat]))
  const alle = { ...STANDAARD_PROFIEL, modus: 'ferrata', maxFerrata: 6, maxSac: 6, onbekendFerrata: true }
  const groepen = ferrataTrajecten(g, alle).filter((x) => x.rang != null && x.rang <= 3 && x.lengte >= 250 && x.lengte <= 900 && /Steig|Ferrata|ferrata/i.test(x.naam)).sort((a, b) => b.lengte - a.lengte)
  for (const gr of groepen.slice(0, N)) {
    const [sl, t] = [...gr.trajecten.entries()].sort((a, b) => b[1].lengte - a[1].lengte)[0]
    const [a, b] = sl.split('>').map(Number)
    const van = g.lonlat(a)
    const naar = g.lonlat(b)
    console.log(`\n${id}: ${gr.naam} (${ferrataLabel(gr.rang)}, ${Math.round(t.lengte)} m ferrata, ingang → uitgang ${Math.round(afstand(van, naar))} m hemelsbreed)`)
    for (const [naam, q] of BR_PROFIELEN) {
      const r = await brouter(van, naar, q)
      if (r.fout) { console.log(`  ${naam.padEnd(28)} geen route (${r.fout})`); rijen.push([naam, 0, 1]); continue }
      const s = aandeel(r.lijn, osm)
      rijen.push([naam, s.op, s.totaal])
      console.log(`  ${naam.padEnd(28)} ${(s.totaal / 1000).toFixed(2)} km, waarvan ${Math.round(s.op)} m over de ferrata (${Math.round((s.op / s.totaal) * 100)}%)`)
    }
    for (const [naam, prof] of OWN) {
      const r = routeVia(g, prof, a, b, [])
      if (!r) { console.log(`  ${naam.padEnd(28)} geen route`); rijen.push([naam, 0, 1]); continue }
      const lijn = padLijn(g, r.codes)
      const s = aandeel(lijn, osm)
      rijen.push([naam, s.op, s.totaal])
      console.log(`  ${naam.padEnd(28)} ${(s.totaal / 1000).toFixed(2)} km, waarvan ${Math.round(s.op)} m over de ferrata (${Math.round((s.op / s.totaal) * 100)}%)`)
    }
  }
}
console.log('\n=== Samenvatting: gemiddeld aandeel van de route dat over de ferrata loopt ===')
for (const naam of [...BR_PROFIELEN.map((x) => x[0]), ...OWN.map((x) => x[0])]) {
  const r = rijen.filter((x) => x[0] === naam)
  console.log(`  ${naam.padEnd(28)} ${Math.round((r.reduce((s, x) => s + x[1] / x[2], 0) / r.length) * 100)}%  (${r.length} ferrata's)`)
}
