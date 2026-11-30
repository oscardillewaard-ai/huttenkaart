// Stap 5 van de Alpen-pipeline: de app-bestanden schrijven uit de ingedeelde punten, de ferrata's en de
// snap-resultaten van de tegels.
//   node tools/alpen/afronden.mjs
// Uitvoer in public/data/alpen/ (formaat: docs/DATA.md):
//   index.json      versie, datums, bronnen, tegellijst, tellingen
//   hutten.json     alle hutten (overnachten) met herkomst per veld en koppeling aan de graaf
//   ferratas.json   alle via ferrata's met originele + genormaliseerde graad, lengte, hoogteverschil, instap/uitstap
//   liften.json     kabelbanen/stoeltjesliften met dal- en bergstation
//   p/<tegel>.json  per tegel: eetplekken, toegangspunten (parkeren, ov, liftdal), toppen, passen, dorpen
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { CONFIG, ndjson, TMP, tegelNaam, tegelVan, UIT } from './gemeen.mjs'
import { vereenvoudig } from '../../public/js/geo.js'

const vandaag = new Date().toISOString().slice(0, 10)
const ing = JSON.parse(await readFile(join(TMP, 'ingedeeld.json'), 'utf8'))
const { ferratas } = JSON.parse(await readFile(join(TMP, 'ferratas-ruw.json'), 'utf8'))

// Snap-resultaten en ferrata-cijfers van alle gebouwde tegels
const snap = new Map()
const ferCijfers = new Map()
const tegels = existsSync(join(UIT, 't')) ? (await readdir(join(UIT, 't'))).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort() : []
for (const t of tegels) {
  const pad = join(TMP, 'snap', `${t}.json`)
  if (!existsSync(pad)) continue
  const s = JSON.parse(await readFile(pad, 'utf8'))
  for (const [id, v] of Object.entries(s.snap)) snap.set(id, { t, x: v.x, y: v.y, d: v.d })
  for (const [i, f] of Object.entries(s.fer)) {
    const c = ferCijfers.get(Number(i)) ?? { l: 0, min: Infinity, max: -Infinity, minP: null, maxP: null, ld: 0 }
    c.l += f.l
    c.ld += f.ld
    if (f.min < c.min) { c.min = f.min; c.minP = f.minP }
    if (f.max > c.max) { c.max = f.max; c.maxP = f.maxP }
    ferCijfers.set(Number(i), c)
  }
}
// Opgeteld stijgen + dalen per ferrata uit de bogen van de tegels (DEM, al afgevlakt). op + af van een boog hangt niet
// af van de looprichting; met het netto hoogteverschil volgt voor de klim van instap naar uitstap:
// op = (totaal + netto) / 2, af = (totaal − netto) / 2. Zo kent de losse tijdschatting ook de tussenklimmen van een
// traverse (Bocchette, Ramsauer), die het netto verschil mist (zie docs/VALIDATIE.md).
const ferVert = new Map()
// Hoogte van de knopen aan ferrata-bogen, op coördinaat (1e-6 graad, zoals de uiteinden in ferratas-ruw.json)
const knoopHoogte = new Map()
const sleutel6 = (lon, lat) => `${Math.round(lon * 1e6)},${Math.round(lat * 1e6)}`
for (const t of tegels) {
  const { edges: E, nodes: N } = JSON.parse(await readFile(join(UIT, 't', `${t}.json`), 'utf8'))
  if (!E.fr) continue
  let x = 0
  let y = 0
  const nx = new Float64Array(N.e.length)
  const ny = new Float64Array(N.e.length)
  for (let i = 0; i < N.e.length; i++) { x += N.dx[i]; y += N.dy[i]; nx[i] = x / 1e7; ny[i] = y / 1e7 }
  for (let e = 0; e < E.fr.length; e++) {
    if (E.fr[e] <= 0) continue
    ferVert.set(E.fr[e] - 1, (ferVert.get(E.fr[e] - 1) || 0) + E.op[e] + E.af[e])
    for (const n of [E.a[e], E.b[e]]) knoopHoogte.set(sleutel6(nx[n], ny[n]), N.e[n])
  }
}
/** Instap en uitstap: de laagste en hoogste ECHTE uiteinden van de OSM-lijn (bij een traverse ligt het laagste punt
 * vaak midden op de route); zonder bruikbare uiteinden het laagste en hoogste punt. */
function instapUitstap(f, c) {
  const eind = (f.uiteinden || []).map(([lon, lat]) => ({ lon, lat, h: knoopHoogte.get(sleutel6(lon, lat)) })).filter((u) => Number.isFinite(u.h))
  if (eind.length >= 2) {
    eind.sort((a, b) => a.h - b.h)
    const lo = eind[0]
    const hi = eind.at(-1)
    return { instap: [r5(lo.lon), r5(lo.lat), Math.round(lo.h)], uitstap: [r5(hi.lon), r5(hi.lat), Math.round(hi.h)], netto: hi.h - lo.h }
  }
  return {
    instap: c?.minP ? [r5(c.minP[0]), r5(c.minP[1]), Math.round(c.min)] : f.uiteinden[0] ? [r5(f.uiteinden[0][0]), r5(f.uiteinden[0][1]), null] : null,
    uitstap: c?.maxP ? [r5(c.maxP[0]), r5(c.maxP[1]), Math.round(c.max)] : f.uiteinden[1] ? [r5(f.uiteinden[1][0]), r5(f.uiteinden[1][1]), null] : null,
    netto: c && Number.isFinite(c.max) ? c.max - c.min : null,
  }
}
const metSnap = (o) => { const s = snap.get(o.id); return s ? { ...o, g: [s.x, s.y], gd: s.d, gt: s.t } : o }
const r5 = (v) => (v == null ? null : +Number(v).toFixed(5))

await mkdir(join(UIT, 'p'), { recursive: true })

// Hutten
const hutten = ing.hutten.map((h) => metSnap({
  id: h.id, naam: h.naam || (h.bemand ? 'Naamloze hut' : 'Naamloos bivak'), lon: h.lon, lat: h.lat, hoogte: h.hoogte, land: h.land, bemand: h.bemand,
  club: h.club, beheer: h.beheer, capaciteit: h.capaciteit, seizoen: h.seizoen, winterraum: h.winterraum, reservering: h.reservering,
  contact: h.contact, wikidata: h.wikidata, refugesInfo: h.refugesInfo || null, avId: h.avId || null, sacId: h.sacId || null,
  gegenrecht: h.gegenrecht, reden: h.reden, alias: h.alias || undefined, bron: h.bron, datum: h.datum,
}))
await writeFile(join(UIT, 'hutten.json'), JSON.stringify({ v: 2, gebouwd: vandaag, hutten }))

// Is de afgevlakte som kleiner dan het netto verschil (kort, steil stuk: afvlakken dempt een wand), dan is op = netto
const opAf = (totaal, netto) => {
  if (!(totaal > 0) || netto == null) return {}
  const op = Math.round(Math.max(netto, (totaal + netto) / 2))
  return { op, af: op - Math.round(netto) }
}

// Ferrata's: cijfers uit de graaf (lengte zoals gerouteerd, hoogteverschil uit de DEM, instap = laagste uiteinde)
const fers = ferratas.map((f) => {
  const c = ferCijfers.get(f.i)
  const iu = instapUitstap(f, c)
  return {
    i: f.i, sleutel: `w${Math.min(...f.wegen)}`, naam: f.naam, origineel: f.origineel, rang: f.rang, onbekendM: f.onbekendM, lengte: f.lengte,
    hm: c && Number.isFinite(c.max) ? Math.round(c.max - c.min) : null,
    ...opAf(ferVert.get(f.i), iu.netto),
    instap: iu.instap,
    uitstap: iu.uitstap,
    ladders: c?.ld || 0, eenrichting: !!f.eenrichting, bbox: f.bbox, relatie: f.relatie, wikidata: f.wikidata, web: f.web, inGraaf: !!c,
  }
})
await writeFile(join(UIT, 'ferratas.json'), JSON.stringify({ v: 2, gebouwd: vandaag, ferratas: fers }))

// Liften
const liften = ing.liften.map((l) => ({ ...l, gDal: snap.get(`${l.id}d`) ? [snap.get(`${l.id}d`).x, snap.get(`${l.id}d`).y] : null, gBerg: snap.get(`${l.id}b`) ? [snap.get(`${l.id}b`).x, snap.get(`${l.id}b`).y] : null }))
await writeFile(join(UIT, 'liften.json'), JSON.stringify({ v: 2, gebouwd: vandaag, liften }))

// Per tegel: eten, toegang, toppen, passen, dorpen. Toegang en eten alleen als ze aan de graaf hangen
// (anders zijn ze voor een wandeltocht niet bruikbaar); toppen en dorpen altijd (kaart en zoeken).
const perTegel = new Map()
const zet = (soort, o, alleenGesnapt) => {
  const m = metSnap(o)
  if (alleenGesnapt && !m.g) return
  const k = tegelNaam(...tegelVan(o.lon, o.lat))
  const x = perTegel.get(k) ?? { eten: [], toegang: [], toppen: [], passen: [], dorpen: [], gletsjers: [] }
  perTegel.set(k, x)
  x[soort].push(m)
}
const gebouwd = new Set(tegels)
for (const e of ing.eten) zet('eten', { id: e.id, naam: e.naam, lon: e.lon, lat: e.lat, hoogte: e.hoogte, soort: e.soort, opening: e.opening, contact: e.contact, reden: e.reden, datum: e.datum }, true)
// Toegangspunten alleen binnen 8 km (hemelsbreed) van een hut: verder weg heb je er voor een huttentocht niets aan
const hutRaster = new Set(ing.hutten.map((h) => `${Math.floor(h.lon * 10)},${Math.floor(h.lat * 10)}`))
const bijHut = (t) => { for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (hutRaster.has(`${Math.floor(t.lon * 10) + dx},${Math.floor(t.lat * 10) + dy}`)) return true; return false }
for (const t of ing.toegang) {
  if (!bijHut(t)) continue
  const { bron: _b, datum: _d, ...rest } = t
  if (rest.capaciteit == null) delete rest.capaciteit
  if (rest.kosten == null) delete rest.kosten
  zet('toegang', rest, true)
}
for (const t of ing.toppen) zet('toppen', { id: t.id, naam: t.naam, lon: t.lon, lat: t.lat, hoogte: t.hoogte, prominent: t.prominent }, false)
for (const p of ing.passen) zet('passen', { id: p.id, naam: p.naam, lon: p.lon, lat: p.lat, hoogte: p.hoogte }, false)
for (const d of ing.dorpen) zet('dorpen', { id: d.id, naam: d.naam, lon: d.lon, lat: d.lat, hoogte: d.hoogte, plaats: d.plaats }, false)
// Gletsjervlakken (vereenvoudigd tot ~25 m) voor de kaartlaag; tegel = die van het zwaartepunt van de buitenring
for await (const g of ndjson(join(TMP, 'gletsjers.ndjson'))) {
  for (const r of g.ringen) {
    const v = vereenvoudig(r, 25)
    if (v.length < 4) continue
    const cx = v.reduce((s2, q) => s2 + q[0], 0) / v.length
    const cy = v.reduce((s2, q) => s2 + q[1], 0) / v.length
    zet('gletsjers', { id: `g${g.id}`, naam: g.naam || null, lon: cx, lat: cy, r: v.map((q) => [+q[0].toFixed(4), +q[1].toFixed(4)]) }, false)
  }
}
// Naamloze toegangspunten krijgen een hint: het dichtstbijzijnde dorp of de dichtstbijzijnde hut (≤ 4 km)
const hulpNamen = [...ing.dorpen.filter((d) => d.naam), ...ing.hutten.filter((h) => h.naam)]
const hr = new Map()
for (const d of hulpNamen) { const k = `${Math.floor(d.lon * 20)},${Math.floor(d.lat * 20)}`; if (!hr.has(k)) hr.set(k, []); hr.get(k).push(d) }
for (const x of perTegel.values()) for (const t of x.toegang) {
  if (t.naam) continue
  let beste = null
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const d of hr.get(`${Math.floor(t.lon * 20) + dx},${Math.floor(t.lat * 20) + dy}`) || []) {
    const a = Math.hypot((d.lon - t.lon) * 76, (d.lat - t.lat) * 111)
    if (a < 4 && (!beste || a < beste.a)) beste = { a, naam: d.naam }
  }
  if (beste) t.bij = beste.naam
}
let nP = 0
for (const [k, x] of perTegel) {
  if (!gebouwd.has(k) && !CONFIG) continue
  await writeFile(join(UIT, 'p', `${k}.json`), JSON.stringify({ v: 2, tegel: k, ...x }))
  nP++
}

const tellingen = {
  hutten: hutten.length,
  bemand: hutten.filter((h) => h.bemand).length,
  huttenAanGraaf: hutten.filter((h) => h.g).length,
  ferratas: fers.length,
  ferratasZonderGraad: fers.filter((f) => f.rang == null).length,
  liften: liften.length,
  tegels: tegels.length,
  eten: ing.eten.length,
  toppen: ing.toppen.length,
}
await writeFile(join(UIT, 'index.json'), JSON.stringify({
  v: 2,
  gebouwd: vandaag,
  osmDatum: process.env.OSM_DATUM || null,
  tegel: CONFIG.tegel,
  grens: CONFIG.grens,
  tegels,
  tellingen,
  bronnen: [
    { naam: 'OpenStreetMap', licentie: 'ODbL 1.0, © OpenStreetMap-bijdragers', url: 'https://www.openstreetmap.org/copyright' },
    { naam: 'Wikidata', licentie: 'CC0', url: 'https://www.wikidata.org' },
    { naam: 'AWS Terrain Tiles (Terrarium)', licentie: 'open data; SRTM, EU-DEM e.a. (bronvermelding)', url: 'https://registry.opendata.aws/terrain-tiles/' },
    { naam: 'Natural Earth (landsgrenzen, alleen voor het rapport)', licentie: 'publiek domein', url: 'https://www.naturalearthdata.com' },
  ],
}))
console.log('klaar:', JSON.stringify(tellingen), `${nP} puntbestanden`)
