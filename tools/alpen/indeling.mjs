// Indeling en koppeling van puntobjecten (puur, getest in tests/indeling.test.mjs).
//  - soortVan(): hut (overnachten) | eten (alleen eten/drinken, lunchstop) | null
//  - eigenaarKlasse(): clubherkenning uit operator/owner-tekst
//  - naamSleutel() / naamGelijk(): genormaliseerde naam en gelijkenis voor het koppelen
// Elke afleiding is een regel die je hier kunt nalezen; nooit iets verzinnen dat niet uit een bron volgt.

const HUT_WOORD = /h[üu]tte|huette|rifugio|refuge|cabane|capanna|chamanna|chamonna|ko[čc]a|haus|heim|biwak|bivacco|bivouac|baite?a? |\bhut\b|schutzh|unterkunft|dom\b|zavetišče/i
const ETEN_NAAM = /alm\b|almh[üu]tte|\balpe?\b|alpbeizli|\bmalga\b|\bmalghe\b|\bbaita\b|jausen|einkehr|gasthaus|gasthof|wirtshaus|buvette|ristoro|alpwirtschaft|bergrestaurant|bergbeizli|\balpage\b|\bstadl\b|schenke|\bkaser\b/i
const ECHTE_HUT = /rifugio|refuge|cabane|capanna|chamanna|schutzh|unterkunft|haus\b|ko[čc]a|\bdom\b/i
const CLUB_WOORD = /alpenverein|alpin|\bCAI\b|\bSAT\b|\bSAC\b|\bCAS\b|\bDAV\b|(?:^|[^A-Za-z])(?:Ö|OE?)AV\b|\bAVS\b|\bPZS\b|\bFFCAM\b|\bCAF\b|naturfreunde|sektion|section|sezione/i

const getal = (v) => {
  if (v == null) return null
  const m = String(v).replace(',', '.').match(/\d+(\.\d+)?/)
  return m ? Number(m[0]) : null
}

export function bedden(t) {
  return getal(t.capacity) ?? getal(t['capacity:beds']) ?? getal(t.beds) ?? getal(t['capacity:persons']) ?? null
}

/**
 * Wat is dit object voor een wandelaar?
 * @param {object} p  {soort (uit de extractie), tags}
 * @param {number|null} hoogte  OSM-ele of DEM-hoogte
 * @returns {{soort:'hut'|'eten', bemand?:boolean, reden:string}|null}
 */
export function soortVan(p, hoogte) {
  const t = p.tags || {}
  const naam = t.name || ''
  const b = bedden(t)
  const club = CLUB_WOORD.test(`${t.operator || ''} ${t.owner || ''}`)
  if (p.soort === 'hut') {
    if (t.tourism === 'wilderness_hut' || t.shelter_type === 'basic_hut' || /bivacco|biwak|bivouac|bivak/i.test(naam)) {
      if (!naam && !b) return null
      return { soort: 'hut', bemand: false, reden: 'OSM: onbewirtschaftete hut / bivak' }
    }
    // Almhütten zijn in OSM vaak als alpine_hut getagd terwijl er niet geslapen kan worden (onderzoek: Tirol ~300).
    if (!b && !club && !t.reservation && ETEN_NAAM.test(naam) && !ECHTE_HUT.test(naam)) {
      return { soort: 'eten', reden: 'OSM: alpine_hut, maar naam (Alm/Malga/Baita…) zonder bedden of clubeigenaar: waarschijnlijk alleen eten' }
    }
    return { soort: 'hut', bemand: true, reden: 'OSM: tourism=alpine_hut' }
  }
  if (p.soort === 'logies') {
    if (!naam || !HUT_WOORD.test(naam)) return null
    if (hoogte == null || hoogte < 1300) return null
    return { soort: 'hut', bemand: true, reden: `OSM: ${t.tourism} met hutnaam op ${Math.round(hoogte)} m` }
  }
  if (p.soort === 'eten') {
    if (!naam) return null
    if ((hoogte != null && hoogte >= 1100) || ETEN_NAAM.test(naam) || HUT_WOORD.test(naam)) return { soort: 'eten', reden: `OSM: ${t.amenity}` }
    return null
  }
  return null
}

/** Eigenaar/beheerder → club. Volgorde telt: "Alpenverein Südtirol" is geen ÖAV, "Sektion München (DAV)" geen ÖAV. */
export function eigenaarKlasse(tekst, land = null) {
  const t = String(tekst || '')
  if (!t.trim()) return null
  if (/alpenverein s[üu]dtirol|\bAVS\b|alpenverein alto adige|club alpino alto adige/i.test(t)) return 'AVS'
  if (/\bSAT\b|societ[àa] degli alpinisti tridentini/i.test(t)) return 'CAI' // SAT is de Trentiner afdeling van de CAI
  if (/\bC\.\s?A\.\s?I\.?|\bCAAI\b|club alpino accademico|\bCAI\b|club alpino italiano|sezione\s+cai|\bSAF\b|societ[àa] alpina friulana|\bSAG\b|societ[àa] alpina delle giulie|\bSEM\b|\bGAM\b/i.test(t)) return 'CAI'
  if (/\bSAC\b|\bCAS\b|schweizer alpen-?club|club alpin suisse|club alpino svizzero|club alpin svizzer|secziun|\bSektion\b.*\bSAC\b/i.test(t)) return 'SAC'
  if (/liechtensteiner alpenverein|\bLAV\b/i.test(t)) return 'LAV'
  if (/naturfreunde|amis de la nature|amici della natura|\bNF\b/i.test(t)) return 'NF'
  if (/\bPZS\b|planinsk[ia] zveza|planinsko dru[šs]tvo|\bPD\b/i.test(t)) return 'PZS'
  if (/\bFFCAM\b|\bCAF\b|club alpin fran[çc]ais|f[ée]d[ée]ration fran[çc]aise des clubs alpins/i.test(t)) return 'FFCAM'
  if (/\bDAV\b|deutscher alpenverein|deutschen alpenvereins|alpenverein\s+(m[üu]nchen|oberland|berchtesgaden|rosenheim)/i.test(t)) return 'DAV'
  if (/österreichischer alpenverein|oesterreichischer alpenverein|(?:^|[^a-z])(?:ö|oe)av\b|alpenverein\s+(austria|edelwei|innsbruck|graz|salzburg|wien|villach|klagenfurt|linz)/i.test(t)) return 'ÖAV'
  if (/\bTVN\b|touristenverein die naturfreunde|österreichischer touristenklub|(?:^|[^A-Za-z])(?:Ö|O)TK\b/i.test(t)) return 'ÖTK'
  if (/\b(sektion|alpenverein)\s+(münchen|muenchen|berlin|hamburg|stuttgart|k[öo]ln|frankfurt|n[üu]rnberg|bayreuth|augsburg|regensburg|w[üu]rzburg|dresden|leipzig|hannover|bremen|d[üu]sseldorf|essen|dortmund|karlsruhe|mannheim|heidelberg|freiburg|ulm|konstanz|kempten|allg[äa]u|oberland|hochland|bamberg|erlangen|coburg|landshut|passau|rosenheim|traunstein|berchtesgaden|garmisch|weilheim|starnberg|memmingen|lindau|kaufbeuren|f[üu]ssen|immenstadt|sonthofen|oberstdorf|schwaben|w[üu]rttemberg|reutlingen|t[üu]bingen|esslingen|pforzheim|wiesbaden|mainz|darmstadt|kassel|g[öo]ttingen|braunschweig|magdeburg|chemnitz|halle|jena|erfurt|gera|plauen|zwickau|rheinland|bonn|aachen|krefeld|wuppertal|barmen|elberfeld|hagen|bochum|duisburg|siegerland|saarbr[üu]cken|trier|koblenz|kiel|l[üu]beck|potsdam|bielefeld|m[üu]nster|osnabr[üu]ck|oldenburg|hildesheim|landsberg|ingolstadt|neuburg|schweinfurt|aschaffenburg|ansbach|f[üu]rth|amberg|weiden|straubing|deggendorf|t[öo]lz|tegernsee|miesbach|wolfratshausen|murnau|mittenwald|starkenburg|hohenzollern|schwarzwald|chiemgau|reichenhall|freilassing|neu-ulm|turner-alpenkr[äa]nzchen|bergbund|t[öo]lzer|g[öo]ppingen|heilbronn|ludwigsburg|offenbach|hanau|gießen|giessen|marburg|fulda|landau|ludwigshafen|kaiserslautern|worms|speyer|duisburg|neuss|m[öo]nchengladbach)\b/i.test(t)) return 'DAV' // Duitse sectie, ook met hut in Oostenrijk
  if (/alpenverein|\bsektion\b|\bAV\b/i.test(t)) {
    // "Alpenverein Sektion X" zonder club: land beslist (Duitse secties met hutten in Oostenrijk staan meestal als DAV).
    if (land === 'DE') return 'DAV'
    if (land === 'AT') return 'ÖAV'
    if (land === 'CH') return 'SAC'
    if (land === 'IT') return 'AVS'
    return 'AV'
  }
  if (/\bgemeinde\b|\bcomune\b|\bcommune\b|\bobčina\b|stadt\b/i.test(t)) return 'gemeente'
  if (/gmbh|\bkg\b|\bog\b|familie|\bfam\.|privat|private|\bsrl\b|\bsnc\b|\bs\.a\.s\b|\bag\b|\bsa\b/i.test(t)) return 'prive'
  return 'anders'
}

export const CLUBS = new Set(['ÖAV', 'DAV', 'AVS', 'CAI', 'SAC', 'LAV', 'PZS', 'FFCAM', 'AV'])

/** Ledenkorting (Gegenrecht/Reciprocity): afgeleid van de club, nooit van de hut zelf bevestigd. */
export function gegenrecht(klasse) {
  if (CLUBS.has(klasse)) return { waarde: 'ja', uitleg: 'Clubhut: leden van een aangesloten vereniging (o.a. NKBV, ÖAV, DAV, AVS, CAI, SAC) krijgen meestal ledentarief (Gegenrecht). Afgeleid van de eigenaar; vraag het bij reserveren na.' }
  if (klasse === 'NF' || klasse === 'ÖTK') return { waarde: 'mogelijk', uitleg: 'Naturfreunde/ÖTK: eigen regeling, niet automatisch. Controleer het bij de hut.' }
  if (klasse === 'prive' || klasse === 'gemeente') return { waarde: 'nee', uitleg: 'Particuliere of gemeentelijke hut: meestal geen ledenkorting. Afgeleid; controleer het bij de hut.' }
  return { waarde: 'onbekend', uitleg: 'Eigenaar onbekend, dus ook de ledenkorting. Vraag het bij reserveren.' }
}

// ---- Namen ----
const STOP = /\b(h[üu]tte|huette|rifugio|rif|refuge|ref|cabane|capanna|chamanna|chamonna|ko[čc]a|koca|biwak|bivacco|biv|bivouac|haus|schutzhaus|hut|baita|alm|alpe|malga|berggasthaus|gasthaus|berghaus|unterkunftshaus|di|del|della|des|de|du|la|le|am|an|der|die|das|zur|zum|im|auf|alla|al|sul|sulla|sur|sous|na|pod|dom|na|v|s)\b/g

export function naamSleutel(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/(huette|hutte|haus|biwak|alm)\b/g, ' ')
    .replace(STOP, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const bigrams = (s) => {
  const t = s.replace(/ /g, '')
  const m = new Map()
  for (let i = 0; i < t.length - 1; i++) { const b = t.slice(i, i + 2); m.set(b, (m.get(b) || 0) + 1) }
  return m
}

/** Dice-gelijkenis van letterparen (0–1) op de genormaliseerde naam. */
export function naamGelijk(a, b) {
  const x = naamSleutel(a)
  const y = naamSleutel(b)
  if (!x || !y) return 0
  if (x === y) return 1
  if (x.length > 3 && y.length > 3 && (x.includes(y) || y.includes(x))) return 0.9
  const A = bigrams(x)
  const B = bigrams(y)
  let n = 0
  let tot = 0
  for (const [k, v] of A) { tot += v; n += Math.min(v, B.get(k) || 0) }
  for (const v of B.values()) tot += v
  return tot ? (2 * n) / tot : 0
}
