// Kostenraming per persoon voor een tocht. Puur (geen DOM).
// LET OP: behalve prijzen uit je eigen boekingslijst zijn ALLE bedragen hier SCHATTINGEN (eigen inschatting van
// typische tarieven in 2026, geen bron). De app toont ze altijd als "schatting".
import { afstand } from './geo.js'

export const DELFT = [4.3571, 52.0116]
const EUR_PER_CHF = 1.05 // aanname

// Halfpension per persoon per nacht (EUR), [niet-lid, lid van een aangesloten club zoals NKBV]. Schatting.
const HP = {
  AV: [76, 58], // DAV/ÖAV/AVS-hutten
  SAC: [100, 84], // in EUR, omgerekend uit CHF
  CAI: [72, 62],
  FFCAM: [70, 58],
  PZS: [50, 42],
  prive: [82, 82],
  onbekend: [78, 72],
}
const hpKlasse = (h) => (['DAV', 'ÖAV', 'AVS', 'AV', 'LAV'].includes(h.club) ? 'AV' : HP[h.club] ? h.club : h.club === 'prive' ? 'prive' : 'onbekend')

// Tol en vignetten per auto, heen en terug, naar land van bestemming via de gebruikelijke route vanaf Delft. Schatting.
const TOL = {
  AT: { bedrag: 30, tekst: 'Oostenrijks vignet (10 dagen) + eventueel tunnel/Brenner' },
  IT: { bedrag: 95, tekst: 'Oostenrijks vignet, Brennertol en Italiaanse snelwegtol (heen en terug)' },
  CH: { bedrag: 45, tekst: 'Zwitsers vignet (CHF 40)' },
  DE: { bedrag: 0, tekst: 'geen tol in Duitsland' },
  FR: { bedrag: 120, tekst: 'Franse snelwegtol (heen en terug)' },
  SI: { bedrag: 50, tekst: 'Oostenrijks en Sloveens vignet' },
  LI: { bedrag: 45, tekst: 'Zwitsers vignet' },
}

export const STANDAARD = { personen: 2, lid: true, verbruik: 6.5, brandstof: 1.85, liftRit: 20, parkeerDag: 8 }

/**
 * @param {object} t
 * @param {object[]} t.hutten     hutrecords per nacht
 * @param {object[]} t.boeking    boekingInfo per hut (zelfde volgorde) met prijsHP/prijsHPLid/valuta
 * @param {object} t.start        {lon, lat, land, kosten:'gratis'|'betaald'|null}
 * @param {number} t.dagen
 * @param {number} t.liftRitten   aantal liftritten dat je van plan bent
 * @param {object|null} t.terug   {km, soort:'ov'|'taxi'|null} terugweg naar de auto bij een lineaire tocht
 */
export function kostenRaming({ hutten, boeking = [], start, dagen, liftRitten = 0, terug = null }, opties = {}) {
  const o = { ...STANDAARD, ...opties }
  const regels = []
  // Hutten
  let hutTotaal = 0
  hutten.forEach((h, i) => {
    const b = boeking[i] || {}
    let bedrag
    let schatting = true
    let uitleg
    if (b.prijsHP != null) {
      bedrag = (o.lid && b.prijsHPLid != null ? b.prijsHPLid : b.prijsHP) * (b.valuta === 'CHF' ? EUR_PER_CHF : 1)
      schatting = false
      uitleg = `uit je boekingslijst${b.bron?.laatstGecheckt ? ` (gecheckt ${b.bron.laatstGecheckt})` : ''}`
    } else if (!h.bemand) {
      bedrag = 10
      uitleg = 'onbemande hut/bivak: vaak gratis of een kleine bijdrage; eigen eten mee'
    } else {
      const k = hpKlasse(h)
      bedrag = HP[k][o.lid ? 1 : 0]
      uitleg = `halfpension, typisch voor ${k === 'AV' ? 'een Alpenvereinshut' : k === 'prive' ? 'een particuliere hut' : k === 'onbekend' ? 'een hut' : `een ${k}-hut`}${o.lid && h.gegenrecht?.waarde === 'ja' ? ', met ledentarief (NKBV/Gegenrecht)' : ''}`
    }
    hutTotaal += bedrag
    regels.push({ soort: 'hut', tekst: `Nacht ${i + 1}: ${h.naam}`, bedrag: Math.round(bedrag), schatting, uitleg })
  })
  // Liften
  if (liftRitten) regels.push({ soort: 'lift', tekst: `${liftRitten} liftrit${liftRitten > 1 ? 'ten' : ''}`, bedrag: liftRitten * o.liftRit, schatting: true, uitleg: `±€${o.liftRit} per rit (enkele reis); zie de liftpagina voor echte prijzen` })
  // Terugweg
  if (terug?.km) {
    const ov = Math.max(4, terug.km * 0.15)
    const taxi = (6 + terug.km * 3) / o.personen
    regels.push({ soort: 'terug', tekst: terug.soort === 'taxi' ? 'Taxi terug naar de auto' : 'Ov terug naar de auto', bedrag: Math.round(terug.soort === 'taxi' ? taxi : ov), schatting: true, uitleg: `ov ±€${Math.round(ov)} p.p.; taxi ±€${Math.round(taxi)} p.p. (${o.personen} personen, €3/km + €6)` })
  }
  // Reis per auto
  if (start?.lon != null) {
    const km = afstand(DELFT, [start.lon, start.lat]) / 1000 * 1.25 * 2
    const brandstof = (km / 100) * o.verbruik * o.brandstof
    const tol = TOL[start.land] || { bedrag: 40, tekst: 'tol/vignetten (onbekend land)' }
    regels.push({ soort: 'auto', tekst: `Auto Delft ↔ start (~${Math.round(km)} km)`, bedrag: Math.round((brandstof + tol.bedrag) / o.personen), schatting: true, uitleg: `brandstof ${o.verbruik} l/100 km à €${o.brandstof} + ${tol.tekst}, gedeeld door ${o.personen}` })
    if (start.kosten !== 'gratis') regels.push({ soort: 'parkeer', tekst: `Parkeren (${dagen} dagen)`, bedrag: Math.round((o.parkeerDag * dagen) / o.personen), schatting: true, uitleg: start.kosten === 'betaald' ? `betaald parkeren volgens OSM; ±€${o.parkeerDag}/dag` : `onbekend of betaald; ±€${o.parkeerDag}/dag gerekend` })
  }
  const totaal = regels.reduce((s, r) => s + r.bedrag, 0)
  return { regels, totaal, hutTotaal: Math.round(hutTotaal), allesSchatting: regels.every((r) => r.schatting), lid: o.lid }
}
