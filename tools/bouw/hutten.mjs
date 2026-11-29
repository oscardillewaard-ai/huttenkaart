// Hutrecords samenstellen uit OpenStreetMap, Wikidata en refuges.info.
// Elk gegeven krijgt zijn bron (`b`): osm | wd | rf | dem | afg (afgeleid).
// Waar een bron niets heeft, blijft het veld leeg: nooit iets verzinnen.
import { afstand } from '../../public/js/geo.js'

const getal = (v) => {
  if (v == null) return null
  const m = String(v).replace(',', '.').match(/-?\d+(\.\d+)?/)
  return m ? Number(m[0]) : null
}

/** Eigenaar → klasse. Volgorde telt: "Alpenverein Südtirol" is geen ÖAV. */
export function eigenaarKlasse(tekst) {
  const t = String(tekst || '')
  if (!t.trim()) return 'onbekend'
  if (/alpenverein s[üu]dtirol|\bAVS\b|alpenverein alto adige|alpenvereinssektion.*(bozen|meran|brixen|sterzing)/i.test(t)) return 'AVS'
  if (/\bCAI\b|club alpino italiano|societ[àa] alpinisti|\bSAT\b|\bSAG\b/i.test(t)) return 'CAI'
  if (/\bSAC\b|schweizer alpen-?club|club alpin suisse/i.test(t)) return 'SAC'
  if (/naturfreunde|\bNF\b/i.test(t)) return 'NF'
  if (/\bDAV\b|deutscher alpenverein|\bsektion\b.*\b(dav|deutsch)/i.test(t)) return 'DAV'
  if (/österreichischer alpenverein|\b(ö|oe|o)av\b|alpenverein|\bsektion\b/i.test(t)) return 'ÖAV'
  if (/gmbh|\bkg\b|familie|\bfam\.|privat|private|\bsrl\b|\bsnc\b|\bag\b/i.test(t)) return 'prive'
  return 'onbekend'
}

const VERENIGING = new Set(['ÖAV', 'DAV', 'AVS', 'CAI', 'SAC'])

/** Ledenkorting (Gegenrecht): afgeleid van de eigenaar, niet van de hut zelf bevestigd. */
export function gegenrecht(klasse) {
  if (VERENIGING.has(klasse)) {
    return { waarde: 'ja', uitleg: 'Hut van een Alpenvereniging: leden van een aangesloten vereniging (o.a. NKBV, ÖAV, DAV, AVS, CAI, SAC) krijgen meestal Gegenrecht. Afgeleid van de eigenaar; vraag het bij reserveren na.' }
  }
  if (klasse === 'NF') return { waarde: 'mogelijk', uitleg: 'Naturfreunde-hut: eigen regeling, geen automatisch Gegenrecht. Controleer het bij de hut.' }
  if (klasse === 'prive') return { waarde: 'nee', uitleg: 'Particuliere hut: meestal geen ledenkorting. Afgeleid van de eigenaar; controleer het bij de hut.' }
  return { waarde: 'onbekend', uitleg: 'Eigenaar onbekend, dus ook de ledenkorting. Vraag het bij reserveren.' }
}

const HUT_NAAM = /h[üu]tte|rifugio|bivacco|biwak|haus|heim|\bhut\b|baita|malga|alm\b/i

/** Seizoen/opening uit OSM-tags, ongeïnterpreteerd. */
function seizoenOsm(t) {
  const delen = []
  if (t.opening_hours) delen.push(t.opening_hours)
  else if (t.seasonal === 'yes') delen.push('seizoensgebonden')
  if (t['opening_hours:signed'] === 'no' && !delen.length) return null
  return delen.join('; ') || null
}

/**
 * @returns {object|null} een hutrecord uit één OSM-element, of null als het geen hut is
 */
export function osmHut(e, gebiedsHoogte) {
  const t = e.tags || {}
  const lat = e.lat ?? e.center?.lat
  const lon = e.lon ?? e.center?.lon
  if (lat == null || !t.name) return null
  const ele = getal(t.ele)
  const soortTag = t.tourism || t.amenity
  // Gasthuizen en hotels tellen alleen als ze een hutnaam hebben én hoog liggen (geen dorpspension).
  if (['guest_house', 'hotel', 'hostel'].includes(soortTag)) {
    if (!HUT_NAAM.test(t.name)) return null
    const h = ele ?? gebiedsHoogte?.(lon, lat)
    if (h == null || h < 1300) return null
  }
  const onbemand = soortTag === 'wilderness_hut' || t.shelter_type === 'basic_hut' || /bivacco|biwak|bivouac/i.test(t.name)
  const eigenaarTekst = t.operator || t.owner || ''
  const klasse = eigenaarKlasse(eigenaarTekst || (t['operator:type'] === 'private' ? 'privat' : ''))
  const cap = getal(t.capacity) ?? getal(t.beds) ?? getal(t.bed) ?? getal(t['capacity:beds'])
  const tel = t.phone || t['contact:phone'] || t['contact:mobile'] || t.mobile || null
  const mail = t.email || t['contact:email'] || null
  const web = t.website || t['contact:website'] || t.url || null
  const datum = (e.timestamp || '').slice(0, 10) || null
  const h = {
    id: `${e.type[0]}${e.id}`,
    naam: t.name,
    lon: +lon.toFixed(5),
    lat: +lat.toFixed(5),
    soort: onbemand ? 'onbemand' : 'bemand',
    hoogte: ele,
    eigenaar: { klasse, tekst: eigenaarTekst || null },
    capaciteit: cap,
    seizoen: seizoenOsm(t),
    contact: { tel, mail, web },
    reservering: t.reservation || t['contact:reservation'] || null,
    wintersluimer: t.winter_room === 'yes' ? true : null,
    wikidata: t.wikidata || null,
    bron: { naam: 'osm', hoogte: ele != null ? 'osm' : null, eigenaar: eigenaarTekst ? 'osm' : null, capaciteit: cap != null ? 'osm' : null, seizoen: seizoenOsm(t) ? 'osm' : null, contact: tel || mail || web ? 'osm' : null },
    datum: { osm: datum, gecontroleerd: t.check_date || null },
  }
  return h
}

/** Wikidata-rijen (SPARQL-bindings) → { QID: {label, ele, cap, eigenaar, web, lat, lon} }. */
export function wikidataMap(bindings) {
  const m = new Map()
  for (const r of bindings) {
    const q = r.i.value.split('/').pop()
    const x = m.get(q) ?? { q }
    m.set(q, x)
    if (r.l?.value) x.label = x.label ?? r.l.value
    if (r.ele) x.ele = x.ele ?? Number(r.ele.value)
    if (r.cap) x.cap = x.cap ?? Number(r.cap.value)
    if (r.ownL?.value) x.eigenaar = x.eigenaar ?? r.ownL.value
    if (r.web) x.web = x.web ?? r.web.value
    if (r.c) {
      const mm = r.c.value.match(/Point\(([-\d.]+) ([-\d.]+)\)/)
      if (mm) { x.lon = Number(mm[1]); x.lat = Number(mm[2]) }
    }
  }
  return m
}

const dichtbij = (a, b, m) => afstand([a.lon, a.lat], [b.lon, b.lat]) <= m

/** Voegt Wikidata en refuges.info samen met de OSM-hutten en geeft de eindlijst. */
export function voegHuttenSamen({ osm, wd, refuges, datums, dem }) {
  const huts = osm.slice()
  const perQ = new Map(huts.filter((h) => h.wikidata).map((h) => [h.wikidata, h]))

  // Wikidata: aanvullen waar OSM niets heeft; nieuwe hutten alleen als er geen OSM-hut vlakbij is.
  for (const x of wd.values()) {
    let h = perQ.get(x.q)
    if (!h && x.lat != null) h = huts.find((o) => dichtbij(o, x, 120))
    if (!h) {
      if (x.lat == null || !x.label) continue
      const klasse = eigenaarKlasse(x.eigenaar)
      huts.push({
        id: `wd${x.q}`, naam: x.label, lon: +x.lon.toFixed(5), lat: +x.lat.toFixed(5), soort: /bivacco|biwak/i.test(x.label) ? 'onbemand' : 'bemand',
        hoogte: x.ele ?? null, eigenaar: { klasse, tekst: x.eigenaar ?? null }, capaciteit: x.cap ?? null, seizoen: null,
        contact: { tel: null, mail: null, web: x.web ?? null }, reservering: null, wintersluimer: null, wikidata: x.q,
        bron: { naam: 'wd', hoogte: x.ele != null ? 'wd' : null, eigenaar: x.eigenaar ? 'wd' : null, capaciteit: x.cap != null ? 'wd' : null, seizoen: null, contact: x.web ? 'wd' : null },
        datum: { wd: datums.wd },
      })
      continue
    }
    h.wikidata ??= x.q
    if (h.hoogte == null && x.ele != null) { h.hoogte = x.ele; h.bron.hoogte = 'wd' }
    if (h.capaciteit == null && x.cap != null) { h.capaciteit = x.cap; h.bron.capaciteit = 'wd' }
    if (!h.eigenaar.tekst && x.eigenaar) { h.eigenaar = { klasse: eigenaarKlasse(x.eigenaar), tekst: x.eigenaar }; h.bron.eigenaar = 'wd' }
    if (!h.contact.web && x.web) { h.contact.web = x.web; h.bron.contact = h.bron.contact || 'wd' }
    h.datum.wd = datums.wd
  }

  // refuges.info (CC BY-SA 2.0): vooral onbewaakte hutten en plaatsen; weinig dekking in dit gebied.
  for (const f of refuges) {
    const p = f.properties || {}
    // Alleen echte hutten en schuilplaatsen; refuges.info kent ook bronnen, toppen en passen.
    if (!/cabane|refuge|g[iî]te|abri|bivouac|bivacco/i.test(p.type?.valeur || '') || /point d.eau|sommet|col\b|lac\b|passage/i.test(p.type?.valeur || '')) continue
    const [lon, lat] = f.geometry.coordinates
    const r = { lon, lat }
    const h = huts.find((o) => dichtbij(o, r, 150))
    const plaatsen = getal(p.places?.valeur)
    const hoogte = getal(p.coord?.alt)
    if (h) {
      if (h.capaciteit == null && plaatsen) { h.capaciteit = plaatsen; h.bron.capaciteit = 'rf' }
      if (h.hoogte == null && hoogte) { h.hoogte = hoogte; h.bron.hoogte = 'rf' }
      h.datum.rf = datums.rf
      continue
    }
    if (!p.nom) continue
    huts.push({
      id: `rf${f.id}`, naam: p.nom, lon: +lon.toFixed(5), lat: +lat.toFixed(5),
      soort: /non gard|libre|cabane/i.test(p.type?.valeur || '') ? 'onbemand' : 'bemand',
      hoogte: hoogte || null, eigenaar: { klasse: 'onbekend', tekst: null }, capaciteit: plaatsen || null, seizoen: null,
      contact: { tel: null, mail: null, web: p.lien || null }, reservering: null, wintersluimer: null, wikidata: null,
      bron: { naam: 'rf', hoogte: hoogte ? 'rf' : null, eigenaar: null, capaciteit: plaatsen ? 'rf' : null, seizoen: null, contact: null },
      datum: { rf: datums.rf },
    })
  }

  // Hoogte uit de hoogtetegels waar niemand een hoogte geeft; daarna afgeleide velden.
  for (const h of huts) {
    if (h.hoogte == null) {
      const d = dem.hoogte(h.lon, h.lat)
      if (d != null) { h.hoogte = Math.round(d); h.bron.hoogte = 'dem' }
    }
    h.hoogte = h.hoogte != null ? Math.round(h.hoogte) : null
    h.gegenrecht = gegenrecht(h.eigenaar.klasse)
    h.bron.gegenrecht = 'afg'
  }
  return huts
}
