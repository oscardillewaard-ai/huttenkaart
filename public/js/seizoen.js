// Periode, sneeuw en gletsjers. Puur rekenwerk, zonder DOM.
//  - openInPeriode(): leest de OSM-tag opening_hours van een hut (alleen maanden/dagen; geen uren) → true/false/null
//  - sneeuwRisico(): HEURISTIEK (schatting, geen meting) op basis van hoogte, maand en hellingsrichting
//  - BRONNEN: officiële sneeuw-, lawine- en bergweerbronnen per land

const MAANDEN = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }

/** "Jun 15" → dag van het jaar (1–366, schrikkeljaar-onafhankelijk genoeg). */
const doy = (m, d = 1) => [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][m - 1] + d
const doyVanDatum = (iso) => { const [, m, d] = iso.split('-').map(Number); return doy(m, d) }
const MAAND_EIND = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/**
 * Bereiken (dag van het jaar) uit opening_hours, of null als er geen maanden in staan.
 * Ondersteunt "Jun-Sep", "Jun 15-Sep 30", "May 20-Oct 10 07:00-22:00", meerdere regels met ";" of ",",
 * "off"/"closed" achter een bereik, en "24/7" (het hele jaar).
 */
export function seizoenBereiken(tekst) {
  if (!tekst) return null
  const t = String(tekst).trim()
  if (/^24\/7$/.test(t)) return { open: [[1, 366]], dicht: [] }
  const open = []
  const dicht = []
  for (const regel of t.split(/;|\|\|/)) {
    const r = regel.trim()
    const re = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s*(\d{1,2})?\s*(?:-\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s*(\d{1,2})?)?/g
    let m
    let gevonden = false
    while ((m = re.exec(r))) {
      gevonden = true
      const m1 = MAANDEN[m[1].toLowerCase()]
      const d1 = m[2] ? Number(m[2]) : 1
      const m2 = m[3] ? MAANDEN[m[3].toLowerCase()] : m1
      const d2 = m[4] ? Number(m[4]) : m[3] ? MAAND_EIND[m2 - 1] : m[2] ? d1 : MAAND_EIND[m1 - 1]
      const a = doy(m1, d1)
      const b = doy(m2, d2)
      const lijst = /\b(off|closed)\b/i.test(r) ? dicht : open
      if (a <= b) lijst.push([a, b])
      else lijst.push([a, 366], [1, b]) // over de jaarwisseling (winterseizoen)
    }
    if (!gevonden && /\b(off|closed)\b/i.test(r) && !/\d/.test(r)) dicht.push([1, 366])
  }
  if (!open.length && !dicht.length) return null
  return { open, dicht }
}

/**
 * Is de hut open van `van` tot `tot` (ISO-datums)? true = volgens OSM open in de hele periode, false = (deels)
 * dicht, null = onbekend (geen seizoen in de data). Uren en weekdagen negeren we bewust.
 */
export function openInPeriode(seizoen, van, tot = van) {
  const b = seizoenBereiken(seizoen)
  if (!b || !van) return null
  const a = doyVanDatum(van)
  const z = doyVanDatum(tot)
  const dagen = a <= z ? [[a, z]] : [[a, 366], [1, z]]
  const binnen = (d, lijst) => lijst.some(([x, y]) => d >= x && d <= y)
  for (const [x, y] of dagen) for (let d = x; d <= y; d++) {
    if (binnen(d, b.dicht)) return false
    if (b.open.length && !binnen(d, b.open)) return false
  }
  return b.open.length ? true : null
}

// ---- Sneeuw (heuristiek) ----
// Gemiddelde hoogte waarboven je op zuid/oost/west-hellingen nog regelmatig sneeuwvelden op paden vindt, per halve
// maand. Ruwe ervaringswaarde voor de Alpen (EIGEN AANNAME, geen meting; varieert sterk per jaar en regio).
// Noordhellingen: 300 m lager. Drempels voor het niveau: zie sneeuwRisico(). Gebruik altijd de actuele bronnen hieronder.
const SNEEUWGRENS = { 6.0: 2300, 6.5: 2500, 7.0: 2750, 7.5: 2900, 8.0: 3050, 8.5: 3100, 9.0: 3000, 9.5: 2800, 10.0: 2500, 10.5: 2200 }

export function sneeuwgrens(iso) {
  const [, m, d] = iso.split('-').map(Number)
  const k = m + (d >= 16 ? 0.5 : 0)
  if (k < 6 || k > 10.5) return 1500 // buiten het zomerseizoen: overal sneeuw mogelijk
  return SNEEUWGRENS[k.toFixed(1)] ?? 2600
}

/**
 * Sneeuwrisico voor een etappe uit het hoogteprofiel [{d, h, lon, lat}] en een datum.
 * De hellingsrichting schatten we uit de looprichting bij het stijgen: loop je omhoog richting zuid, dan ligt de
 * helling op het noorden. Geeft {niveau: 'laag'|'middel'|'hoog', mHoog, mNoord, grens, uitleg}.
 */
export function sneeuwRisico(profiel, iso) {
  if (!iso || !profiel?.length) return null
  const grens = sneeuwgrens(iso)
  let mHoog = 0
  let mNoord = 0
  for (let i = 1; i < profiel.length; i++) {
    const a = profiel[i - 1]
    const b = profiel[i]
    const d = b.d - a.d
    const dh = b.h - a.h
    // looprichting omhoog (graden, 0 = noord)
    const dx = (b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180)
    const dy = b.lat - a.lat
    let koers = (Math.atan2(dx, dy) * 180) / Math.PI
    if (dh < 0) koers += 180 // dalend: de helling stijgt de andere kant op
    koers = (koers + 360) % 360
    const noordHelling = Math.abs(dh) / Math.max(1, d) > 0.08 && koers > 135 && koers < 225
    const g = noordHelling ? grens - 300 : grens
    if (Math.max(a.h, b.h) > g) { mHoog += d; if (noordHelling) mNoord += d }
  }
  const niveau = mHoog > 2500 || mNoord > 800 ? 'hoog' : mHoog > 300 || mNoord > 150 ? 'middel' : 'laag'
  const top = Math.max(...profiel.map((p) => p.h))
  return {
    niveau, mHoog: Math.round(mHoog), mNoord: Math.round(mNoord), grens,
    uitleg: `Schatting: rond ${iso.slice(5)} liggen boven ~${grens} m (noordhellingen ~${grens - 300} m) vaak nog sneeuwvelden. Deze etappe komt tot ${Math.round(top)} m${mHoog ? `, ${Math.round(mHoog)} m daarvan boven die grens${mNoord ? ` (${Math.round(mNoord)} m op noordhellingen)` : ''}` : ''}. Controleer de actuele situatie.`,
  }
}

export const GLETSJER_ADVIES = {
  kop: 'Gletsjerervaring en -uitrusting nodig',
  tekst: 'Deze route steekt een gletsjer over. Ga alleen met ervaring in touwgroepen en spleetredding, of met een berggids.',
  uitrusting: ['Stijgijzers (passend op je schoenen)', 'Pickel', 'Klimgordel', 'Touw (per touwgroep, min. 30 m)', 'Ijsschroef, prusiks en karabiners voor spleetredding', 'Helm'],
  voorbereiding: ['Gletsjercursus (bijv. NKBV of Alpenverein) of een gids inhuren', 'Spleetredding oefenen', 'Vroeg vertrekken: sneeuwbruggen zijn ’s ochtends het stevigst', 'Bij de hut navragen hoe de gletsjer er nu bij ligt'],
}

/** Officiële bronnen per land (sneeuw, lawines, bergweer). */
export const BRONNEN = {
  AT: [
    { naam: 'Lawinenwarndienste Österreich (lawinen.at)', url: 'https://www.lawinen.at' },
    { naam: 'Euregio-lawinebulletin (Tirol, Zuid-Tirol, Trentino)', url: 'https://avalanche.report' },
    { naam: 'GeoSphere Austria bergweer', url: 'https://www.geosphere.at' },
  ],
  CH: [
    { naam: 'SLF – sneeuw en lawines', url: 'https://www.slf.ch' },
    { naam: 'MeteoSchweiz', url: 'https://www.meteoschweiz.admin.ch' },
  ],
  DE: [
    { naam: 'Lawinenwarndienst Bayern', url: 'https://www.lawinenwarndienst-bayern.de' },
    { naam: 'DWD Alpenwetter', url: 'https://www.dwd.de/DE/leistungen/alpenwetterbericht/alpenwetterbericht.html' },
  ],
  IT: [
    { naam: 'Euregio-lawinebulletin (Zuid-Tirol, Trentino)', url: 'https://avalanche.report' },
    { naam: 'AINEVA (lawinebulletins Italiaanse Alpen)', url: 'https://www.aineva.it' },
    { naam: 'Meteo Zuid-Tirol', url: 'https://wetter.provinz.bz.it' },
    { naam: 'Meteotrentino', url: 'https://www.meteotrentino.it' },
  ],
  FR: [
    { naam: 'Météo-France montagne (BERA)', url: 'https://meteofrance.com/meteo-montagne' },
  ],
  SI: [
    { naam: 'ARSO (weer en lawines Slovenië)', url: 'https://meteo.arso.gov.si' },
  ],
  LI: [{ naam: 'SLF – sneeuw en lawines', url: 'https://www.slf.ch' }],
  ALLE: [{ naam: 'EAWS – alle Europese lawinediensten', url: 'https://www.avalanches.org' }],
}
