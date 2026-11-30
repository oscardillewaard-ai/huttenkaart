// Stap 2 van de Alpen-pipeline: puntobjecten indelen, koppelen en ontdubbelen.
//   node tools/alpen/punten.mjs
// Leest tmp/alpen/punten.ndjson + liften.ndjson (uit extraheer.py), Wikidata (CC0) en Natural Earth-landsgrenzen
// (publiek domein). Schrijft tmp/alpen/ingedeeld.json: hutten, eten, toegang, toppen, passen, dorpen, liften.
// Herkomst per veld in `bron` (osm|wd|dem|afg) en datums in `datum`. Twijfelgevallen bij het koppelen gaan naar
// tmp/alpen/review-koppelen.csv; vaste beslissingen staan in data/koppel-beslissingen.json.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { afstand, Raster } from '../../public/js/geo.js'
import { Dem } from './dem.mjs'
import { getal, inVeelhoek, ndjson, ROOT, TMP, UA, slaap } from './gemeen.mjs'
import { bedden, CLUBS, eigenaarKlasse, gegenrecht, naamGelijk, soortVan } from './indeling.mjs'

const BRON = join(ROOT, 'tmp/bron')
const vandaag = new Date().toISOString().slice(0, 10)

// ---------- Landen (Natural Earth 1:10m, ~1 km nauwkeurig: aan een grenskam kan een hut verkeerd vallen) ----------
async function landen() {
  const pad = join(BRON, 'ne_admin0.geojson')
  if (!existsSync(pad)) {
    await mkdir(BRON, { recursive: true }) // in CI bestaat tmp/bron nog niet (alleen tmp/bron/dem uit de cache, soms)
    const res = await fetch('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_0_countries.geojson', { headers: { 'User-Agent': UA } })
    if (!res.ok) throw new Error(`Natural Earth-landsgrenzen niet op te halen: HTTP ${res.status}`)
    await writeFile(pad, Buffer.from(await res.arrayBuffer()))
  }
  const d = JSON.parse(await readFile(pad, 'utf8'))
  const lijst = []
  for (const f of d.features) {
    const code = f.properties.ISO_A2_EH
    if (!['AT', 'CH', 'DE', 'IT', 'FR', 'SI', 'LI', 'MC'].includes(code)) continue
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
    for (const p of polys) {
      const r = p[0]
      let w = 180, s = 90, e = -180, n = -90
      for (const [x, y] of r) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y }
      if (e < 4 || w > 17 || n < 43 || s > 49) continue
      lijst.push({ code, r, b: [w, s, e, n] })
    }
  }
  return (lon, lat) => {
    for (const { code, r, b } of lijst) {
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue
      let binnen = false
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, yi] = r[i]
        const [xj, yj] = r[j]
        if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) binnen = !binnen
      }
      if (binnen) return code
    }
    return null
  }
}

// ---------- Wikidata (CC0): ID-brug, hoogte, capaciteit, beheerder ----------
async function wikidata() {
  const pad = join(BRON, 'wd_alpen.json')
  if (!existsSync(pad)) {
    const q = `SELECT ?i ?l ?c ?ele ?cap ?opL ?opPL ?ownL ?ownPL ?web ?dav ?oeav ?sac ?pzs ?rf ?osmn ?osmw WHERE {
  ?i wdt:P31/wdt:P279* wd:Q182676 ; wdt:P625 ?c .
  FILTER(geof:longitude(?c) > 5.0 && geof:longitude(?c) < 16.5 && geof:latitude(?c) > 43.5 && geof:latitude(?c) < 48.3)
  OPTIONAL { ?i wdt:P2044 ?ele } OPTIONAL { ?i wdt:P1083 ?cap } OPTIONAL { ?i wdt:P856 ?web }
  OPTIONAL { ?i wdt:P137 ?op . OPTIONAL { ?op wdt:P749 ?opP } }
  OPTIONAL { ?i wdt:P127 ?own . OPTIONAL { ?own wdt:P749 ?ownP } }
  OPTIONAL { ?i wdt:P5757 ?dav } OPTIONAL { ?i wdt:P5759 ?oeav } OPTIONAL { ?i wdt:P5761 ?sac } OPTIONAL { ?i wdt:P5758 ?pzs }
  OPTIONAL { ?i wdt:P10016 ?rf } OPTIONAL { ?i wdt:P11693 ?osmn } OPTIONAL { ?i wdt:P10689 ?osmw }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "de,it,fr,sl,en". ?i rdfs:label ?l . ?op rdfs:label ?opL . ?opP rdfs:label ?opPL . ?own rdfs:label ?ownL . ?ownP rdfs:label ?ownPL }
}`
    for (let poging = 1; poging <= 4; poging++) {
      const res = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'query=' + encodeURIComponent(q), signal: AbortSignal.timeout(180_000) })
      if (res.ok) { await mkdir(BRON, { recursive: true }); await writeFile(pad, await res.text()); break }
      await slaap(20_000 * poging)
    }
    if (!existsSync(pad)) throw new Error('Wikidata-query mislukt na 4 pogingen (query.wikidata.org)')
  }
  const m = new Map()
  for (const r of JSON.parse(await readFile(pad, 'utf8')).results.bindings) {
    const q = r.i.value.split('/').pop()
    const x = m.get(q) ?? { q }
    m.set(q, x)
    if (r.l?.value && !/^Q\d+$/.test(r.l.value)) x.label ??= r.l.value
    if (r.ele) x.ele ??= Math.round(Number(r.ele.value))
    if (r.cap) x.cap ??= Number(r.cap.value)
    if (r.web) x.web ??= r.web.value
    const beheer = [r.ownL?.value, r.ownPL?.value, r.opL?.value, r.opPL?.value].filter((v) => v && !/^Q\d+$/.test(v)).join(' / ')
    if (beheer) x.beheer ??= beheer
    for (const k of ['dav', 'oeav', 'sac', 'pzs', 'rf']) if (r[k]) x[k] ??= r[k].value
    if (r.osmn) x.osm ??= `n${r.osmn.value}`
    if (r.osmw) x.osm ??= `w${r.osmw.value}`
    const mm = r.c?.value.match(/Point\(([-\d.]+) ([-\d.]+)\)/)
    if (mm) { x.lon = Number(mm[1]); x.lat = Number(mm[2]) }
  }
  return m
}

const contact = (t) => ({
  tel: t.phone || t['contact:phone'] || t['contact:mobile'] || t.mobile || null,
  mail: t.email || t['contact:email'] || null,
  web: t.website || t['contact:website'] || t.url || null,
})

const ele = (t) => {
  const v = getal(t.ele)
  return v != null && v > 0 && v < 4900 ? Math.round(v) : null
}

/** Rijkere van twee dubbele OSM-objecten houden (meeste tags), de ander als alias. */
const rijkdom = (p) => Object.keys(p.tags).length + (p.tags.capacity ? 5 : 0) + (p.tags.operator ? 5 : 0)

async function main() {
  console.log('punten lezen …')
  const ruw = []
  for await (const p of ndjson(join(TMP, 'punten.ndjson'))) ruw.push(p)
  // Alleen lokaal: aanvulling voor stroken zonder PBF (zie aanvul-overpass.mjs)
  if (existsSync(join(TMP, 'punten-aanvulling.ndjson'))) for await (const p of ndjson(join(TMP, 'punten-aanvulling.ndjson'))) ruw.push(p)
  const liftenRuw = []
  for await (const l of ndjson(join(TMP, 'liften.ndjson'))) liftenRuw.push(l)
  console.log(`  ${ruw.length} punten, ${liftenRuw.length} liften`)

  const land = await landen()
  // Grove hoogte (z10, ~110 m pixel) alleen waar OSM geen ele heeft en we de hoogte nodig hebben voor de indeling.
  const dem = new Dem({ z: 10, max: 5000 })
  await dem.laad([5.0, 43.5, 16.5, 48.3])
  const beslissingen = existsSync(join(ROOT, 'data/koppel-beslissingen.json')) ? JSON.parse(await readFile(join(ROOT, 'data/koppel-beslissingen.json'), 'utf8')) : {}

  // ---------- Indelen ----------
  const hutten = []
  const eten = []
  const toegang = []
  const toppen = []
  const passen = []
  const dorpen = []
  const liftstations = []
  for (const p of ruw) {
    const t = p.tags
    const lc = land(p.lon, p.lat)
    const h = ele(t)
    const hoogte = h ?? (dem.hoogte(p.lon, p.lat) != null ? Math.round(dem.hoogte(p.lon, p.lat)) : null)
    const basis = { id: p.id, naam: t.name || null, lon: +p.lon.toFixed(5), lat: +p.lat.toFixed(5), hoogte, land: lc, bron: { hoogte: h != null ? 'osm' : 'dem' }, datum: { osm: p.ts, gecontroleerd: t.check_date || null } }
    if (p.soort === 'hut' || p.soort === 'logies' || p.soort === 'eten') {
      const s = soortVan(p, hoogte)
      if (!s) continue
      const c = contact(t)
      const beheerTekst = t.operator || t.owner || null
      const rec = {
        ...basis,
        tags: t,
        reden: s.reden,
        contact: c,
        bron: { ...basis.bron, naam: 'osm', contact: c.tel || c.mail || c.web ? 'osm' : null },
      }
      if (s.soort === 'hut') {
        hutten.push({
          ...rec,
          bemand: s.bemand,
          beheer: beheerTekst,
          capaciteit: bedden(t),
          seizoen: t.opening_hours || (t.seasonal && t.seasonal !== 'no' ? `seizoen: ${t.seasonal}` : null),
          winterraum: t.winter_room === 'yes' ? (getal(t['winter_room:capacity']) ?? true) : t.winter_room === 'no' ? false : null,
          reservering: t.reservation || null,
          wikidata: /^Q\d+$/.test(t.wikidata || '') ? t.wikidata : null,
          refugesInfo: t['ref:refuges.info'] || null,
          bron: { ...rec.bron, beheer: beheerTekst ? 'osm' : null, capaciteit: bedden(t) != null ? 'osm' : null, seizoen: t.opening_hours ? 'osm' : null },
        })
      } else {
        eten.push({ ...rec, soort: t.amenity || t.tourism, opening: t.opening_hours || null })
      }
      continue
    }
    if (p.soort === 'top') { if (hoogte) toppen.push({ ...basis, prominent: !!(t.wikidata || t.wikipedia), via: t.via_ferrata ? true : null }); continue }
    if (p.soort === 'pas') { passen.push(basis); continue }
    if (p.soort === 'dorp') { dorpen.push({ ...basis, plaats: t.place }); continue }
    if (p.soort === 'liftstation') { liftstations.push({ ...basis, naam: t.name || null }); continue }
    if (p.soort === 'parkeer') {
      if (/^(private|no|customers|permit|delivery)$/.test(t.access || '')) continue
      if (/^(underground|multi-storey|rooftop|garage_boxes|carports)$/.test(t.parking || '')) continue
      const kosten = t.fee === 'yes' ? 'betaald' : t.fee === 'no' ? 'gratis' : null
      toegang.push({ ...basis, soort: 'parkeer', capaciteit: getal(t.capacity), kosten, bron: { ...basis.bron, kosten: kosten ? 'osm' : null } })
      continue
    }
    if (p.soort === 'ov') {
      if (!t.name) continue
      toegang.push({ ...basis, soort: 'ov', ovSoort: t.railway ? 'trein' : 'bus' })
    }
  }

  // ---------- Ontdubbelen: dezelfde hut als knoop én als gebouw (of twee keer getagd) ----------
  const ontdubbel = (lijst, straal) => {
    const r = new Raster(0.01)
    lijst.forEach((h, i) => r.voegToe(h.lon, h.lat, i))
    const weg = new Set()
    for (let i = 0; i < lijst.length; i++) {
      if (weg.has(i)) continue
      const a = lijst[i]
      for (const j of r.dichtbij(a.lon, a.lat, 0.004)) {
        if (j === i || weg.has(j)) continue
        const b = lijst[j]
        if (afstand([a.lon, a.lat], [b.lon, b.lat]) > straal) continue
        if (!(a.naam && b.naam && naamGelijk(a.naam, b.naam) >= 0.85)) continue
        const [houd, laat] = rijkdom(a) >= rijkdom(b) ? [a, b] : [b, a]
        houd.alias = [...(houd.alias || []), laat.id]
        for (const k of ['capaciteit', 'seizoen', 'beheer', 'wikidata', 'reservering']) if (houd[k] == null && laat[k] != null) { houd[k] = laat[k]; houd.bron[k] = 'osm' }
        weg.add(houd === a ? j : i)
        if (houd !== a) break
      }
    }
    return lijst.filter((_, i) => !weg.has(i))
  }
  const h0 = hutten.length
  const huttenU = ontdubbel(hutten, 150)
  const etenU = ontdubbel(eten, 100)
  // Een eetplek die ook als hut bestaat (zelfde naam, ≤150 m) is geen aparte lunchstop.
  const hr = new Raster(0.01)
  huttenU.forEach((h) => hr.voegToe(h.lon, h.lat, h))
  const etenZonderHut = etenU.filter((e) => !hr.dichtbij(e.lon, e.lat, 0.003).some((h) => afstand([h.lon, h.lat], [e.lon, e.lat]) < 150 && naamGelijk(h.naam, e.naam) >= 0.85))
  console.log(`  hutten ${h0} → ${huttenU.length} na ontdubbelen; eten ${eten.length} → ${etenZonderHut.length}`)

  // ---------- Wikidata koppelen: harde sleutel, anders ≤300 m (bivak ≤150 m) + naam ≥0,85 + Δhoogte ≤100 m ----------
  const wd = await wikidata()
  const perQ = new Map(huttenU.filter((h) => h.wikidata).map((h) => [h.wikidata, h]))
  const perOsm = new Map()
  for (const h of huttenU) { perOsm.set(h.id, h); for (const a of h.alias || []) perOsm.set(a, h) }
  const review = [['wikidata', 'wd_naam', 'osm_id', 'osm_naam', 'afstand_m', 'naam_gelijk', 'dhoogte', 'reden']]
  const koppel = { sleutel: 0, osmId: 0, ruimtelijk: 0, nieuw: 0 }
  const referentie = []
  for (const x of wd.values()) {
    let h = perQ.get(x.q)
    if (h) koppel.sleutel++
    if (!h && x.osm && perOsm.has(x.osm)) { h = perOsm.get(x.osm); koppel.osmId++ }
    if (!h && x.lat != null && x.label) {
      const besluit = beslissingen[x.q]
      if (besluit !== 'geen') {
        const kand = hr.dichtbij(x.lon, x.lat, 0.005).map((o) => ({ o, d: afstand([o.lon, o.lat], [x.lon, x.lat]), n: naamGelijk(o.naam, x.label) })).filter((k) => k.d <= (k.o.bemand ? 300 : 150))
        kand.sort((p1, p2) => p2.n - p1.n || p1.d - p2.d)
        const k = besluit ? kand.find((c) => c.o.id === besluit) : kand[0]
        if (k && (!k.o.wikidata || k.o.wikidata === x.q)) {
          const dh = x.ele != null && k.o.hoogte != null ? Math.abs(x.ele - k.o.hoogte) : 0
          if (besluit || (k.n >= 0.85 && dh <= 100)) { h = k.o; koppel.ruimtelijk++ } else if (k.n >= 0.5) review.push([x.q, x.label, k.o.id, k.o.naam, Math.round(k.d), k.n.toFixed(2), dh, 'twijfel'])
        }
      }
    }
    const wdClub = x.beheer ? eigenaarKlasse(x.beheer, land(x.lon, x.lat)) : x.sac ? 'SAC' : null
    // Clubhut uit Wikidata zonder OSM-tegenhanger: toevoegen (CC0), tenzij er een gelijknamige hut binnen 500 m ligt.
    if (!h && x.lat != null && x.label && CLUBS.has(wdClub) && inVeelhoek(x.lon, x.lat)) {
      const buur = hr.dichtbij(x.lon, x.lat, 0.008).some((o) => afstand([o.lon, o.lat], [x.lon, x.lat]) < 500 && naamGelijk(o.naam, x.label) >= 0.6)
      if (!buur) {
        h = {
          id: `wd${x.q}`, naam: x.label, lon: +x.lon.toFixed(5), lat: +x.lat.toFixed(5), hoogte: x.ele ?? null, land: land(x.lon, x.lat),
          bemand: !/bivacco|biwak|bivouac/i.test(x.label), beheer: x.beheer, capaciteit: x.cap ?? null, seizoen: null, winterraum: null, reservering: null,
          wikidata: x.q, refugesInfo: x.rf || null, contact: { tel: null, mail: null, web: x.web ?? null }, tags: {}, reden: 'Wikidata: berghut van een club, niet in OSM gevonden',
          bron: { naam: 'wd', hoogte: x.ele != null ? 'wd' : null, beheer: 'wd', capaciteit: x.cap != null ? 'wd' : null, contact: x.web ? 'wd' : null },
          datum: { wd: vandaag },
        }
        huttenU.push(h)
        hr.voegToe(h.lon, h.lat, h)
        koppel.nieuw++
      }
    }
    referentie.push({ q: x.q, naam: x.label, lon: x.lon, lat: x.lat, club: wdClub, sac: x.sac || null, dav: x.dav || null, oeav: x.oeav || null, hut: h?.id ?? null, inAlpen: x.lon != null && inVeelhoek(x.lon, x.lat) })
    if (!h) continue
    h.wikidata ??= x.q
    h.bron.wikidata = h.bron.wikidata || (h.tags.wikidata ? 'osm' : 'wd')
    h.datum.wd = vandaag
    if (h.bron.hoogte !== 'osm' && x.ele != null) { h.hoogte = x.ele; h.bron.hoogte = 'wd' }
    if (h.capaciteit == null && x.cap != null) { h.capaciteit = x.cap; h.bron.capaciteit = 'wd' }
    if (x.beheer) { h.wdBeheer = x.beheer }
    if (!h.beheer && x.beheer) { h.beheer = x.beheer; h.bron.beheer = 'wd' }
    if (!h.refugesInfo && x.rf) h.refugesInfo = x.rf
    if (x.dav || x.oeav) h.avId = { dav: x.dav || null, oeav: x.oeav || null }
    if (x.sac) h.sacId = x.sac
    if (!h.contact.web && x.web) { h.contact.web = x.web; h.bron.contact = h.bron.contact || 'wd' }
  }
  console.log(`  Wikidata: ${wd.size} items; gekoppeld ${JSON.stringify(koppel)}; ${review.length - 1} naar review`)
  await writeFile(join(TMP, 'review-koppelen.csv'), review.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'))
  await writeFile(join(TMP, 'wd-referentie.json'), JSON.stringify(referentie))

  // ---------- Club en Gegenrecht ----------
  for (const h of huttenU) {
    let club = eigenaarKlasse(h.beheer, h.land)
    let bron = h.bron.beheer || null
    // OSM zegt niets bruikbaars, Wikidata wel? Dan Wikidata.
    if ((!club || club === 'anders' || club === 'AV') && h.wdBeheer) {
      const c2 = eigenaarKlasse(h.wdBeheer, h.land)
      if (c2 && c2 !== 'anders') { club = c2; bron = 'wd' }
    }
    if ((!club || club === 'anders') && h.sacId) { club = 'SAC'; bron = 'wd' }
    if (!club && h.avId) { club = 'AV'; bron = 'wd' } // in de Alpenverein-huttendatabank, club onbekend
    h.club = club
    h.bron.club = club ? `afg:${bron || 'osm'}` : null
    h.gegenrecht = gegenrecht(club)
    h.bron.gegenrecht = 'afg'
    delete h.wdBeheer
  }

  // ---------- Liften: dal- en bergstation uit de lijn (laagste uiteinde = dal) ----------
  const liften = []
  for (const l of liftenRuw) {
    const a = l.lijn[0]
    const b = l.lijn.at(-1)
    const ha = dem.hoogte(a[0], a[1])
    const hb = dem.hoogte(b[0], b[1])
    const t = l.tags
    if (t.aerialway === 'chair_lift' && t['aerialway:access'] === 'exit') continue
    const [dal, berg] = (ha ?? 0) <= (hb ?? 0) ? [a, b] : [b, a]
    const lengte = l.lijn.reduce((s, p, i) => (i ? s + afstand(l.lijn[i - 1], p) : 0), 0)
    const duur = getal(t['aerialway:duration'])
    liften.push({
      id: l.id, naam: t.name || null, soort: l.soort, dal: [+dal[0].toFixed(5), +dal[1].toFixed(5)], berg: [+berg[0].toFixed(5), +berg[1].toFixed(5)],
      hoogteDal: ha != null ? Math.round(Math.min(ha, hb ?? ha)) : null, hoogteBerg: hb != null ? Math.round(Math.max(hb, ha ?? hb)) : null,
      lengte: Math.round(lengte), duurMin: duur ?? Math.max(4, Math.round(lengte / (l.soort === 'chair_lift' ? 150 : 300))), bron: { duurMin: duur != null ? 'osm' : 'afg' },
      // In OSM staat zelden of een lift in de zomer rijdt; daarom altijd "controleer".
      zomer: t['aerialway:summer'] ?? (t.opening_hours ? null : null), opening: t.opening_hours || null, web: t.website || null,
      land: land(dal[0], dal[1]), lijn: l.lijn.length > 2 ? [l.lijn[0], l.lijn.at(-1)] : l.lijn, datum: { osm: null },
    })
  }
  for (const l of liften) toegang.push({ id: `${l.id}d`, naam: l.naam ? `${l.naam} (dalstation)` : 'Dalstation lift', lon: l.dal[0], lat: l.dal[1], hoogte: l.hoogteDal, land: l.land, soort: 'lift', lift: l.id, bron: { hoogte: 'dem' }, datum: {} })

  const uit = {
    gebouwd: vandaag,
    hutten: huttenU.map(({ tags, ...h }) => ({ ...h, osm: { tourism: tags.tourism, amenity: tags.amenity } })),
    eten: etenZonderHut.map(({ tags: _tags, ...e }) => e),
    toegang, toppen, passen, dorpen, liften,
  }
  await writeFile(join(TMP, 'ingedeeld.json'), JSON.stringify(uit))
  const tel = (l, k) => l.reduce((m, x) => ((m[x[k] ?? '-'] = (m[x[k] ?? '-'] || 0) + 1), m), {})
  console.log('  hutten per land', tel(uit.hutten, 'land'))
  console.log('  hutten per club', tel(uit.hutten, 'club'))
  console.log('  toegang', tel(toegang, 'soort'), 'toppen', toppen.length, 'eten', uit.eten.length, 'liften', liften.length)
}

await main()
