// Een tocht is een PLAN (hutten in volgorde, optioneel start- en eindpunt, en
// sleep-punten per etappe) plus een PROFIEL (graad-limieten). De etappes
// worden daaruit steeds opnieuw uitgerekend op het gebiedspakket: het plan
// bevat alleen hut-id's en coördinaten, nooit boog-nummers, zodat een
// nieuwe versie van de data een opgeslagen tocht niet breekt.
import { boogToegestaan, STANDAARD_PROFIEL } from './graaf.js'
import { padLijn, padProfiel, padSegmenten, padStats, routeVia, wandelAlternatief } from './etappe.js'
import { F_ONBEKEND, rangVanCode } from './graad.js'
import { ferrataLabel } from './graad.js'
import { uren } from './tijd.js'

/** Van {type, id, lon, lat} naar een routeerbaar punt {n, nd, naam, lon, lat, id}, of null. */
export function maakPunt(g, data, p) {
  if (!p) return null
  if (p.type === 'hut') {
    const h = data.hutten.get(p.id)
    if (!h || h.n == null) return null
    return { n: h.n, nd: h.nd || 0, naam: h.naam, lon: h.lon, lat: h.lat, id: h.id, hut: h }
  }
  if (p.type === 'poi') {
    const q = data.poi.get(p.id)
    if (q && q.n != null) return { n: q.n, nd: q.nd || 0, naam: q.naam, lon: q.lon, lat: q.lat, id: q.id }
  }
  const s = g.dichtstbijzijndeKnoop(p.lon, p.lat, { straalM: 1500 })
  if (!s) return null
  return { n: s.n, nd: 0, naam: p.naam || 'Punt op de kaart', lon: p.lon, lat: p.lat, id: null }
}

/** De reeks punten van een plan: [start?, ...huts, eind?]. */
export function planPunten(g, data, plan) {
  const lijst = []
  if (plan.start) lijst.push(plan.start)
  for (const id of plan.huts || []) lijst.push({ type: 'hut', id })
  if (plan.eind) lijst.push(plan.eind)
  return lijst.map((p) => maakPunt(g, data, p))
}

/** Ferrata-ingangen en -uitgangen op een pad, voor waypoints. */
export function ferrataIngangen(g, codes) {
  const uit = []
  let huidig = null
  for (const c of codes) {
    const e = c >> 1
    const f = g.E.f[e]
    if (f) {
      const pts = g.punten(c)
      if (!huidig) {
        huidig = { lon: pts[0][0], lat: pts[0][1], hoogte: pts[0][2], naam: g.naam(e), rang: f === F_ONBEKEND ? null : rangVanCode(f), uit: null }
        uit.push(huidig)
      }
      huidig.uit = { lon: pts.at(-1)[0], lat: pts.at(-1)[1], hoogte: pts.at(-1)[2] }
      const r = f === F_ONBEKEND ? null : rangVanCode(f)
      if (r != null && (huidig.rang == null || r > huidig.rang)) huidig.rang = r
      if (!huidig.naam) huidig.naam = g.naam(e)
    } else huidig = null
  }
  return uit
}

/**
 * Rekent alle etappes van een tocht uit.
 * @returns {{etappes: object[], totaal: object, ontbreekt: string[]}}
 */
export function berekenTocht(g, data, plan, profiel = STANDAARD_PROFIEL, { alternatieven = true } = {}) {
  const punten = planPunten(g, data, plan)
  const ontbreekt = []
  const etappes = []
  for (let i = 0; i < punten.length - 1; i++) {
    const a = punten[i]
    const b = punten[i + 1]
    if (!a || !b) {
      ontbreekt.push(!a ? 'startpunt' : 'volgend punt')
      etappes.push({ nr: i, van: a, naar: b, fout: 'Punt niet aan een pad te koppelen' })
      continue
    }
    const vias = (plan.vias?.[i] || [])
      .map(([lon, lat]) => g.dichtstbijzijnde(lon, lat, { straalM: 350, toegestaan: (e) => boogToegestaan(g, e, profiel) }))
      .filter(Boolean)
      .map((v) => ({ e: v.e }))
    const r = routeVia(g, profiel, a.n, b.n, vias)
    if (!r) {
      etappes.push({ nr: i, van: a, naar: b, fout: 'Geen route binnen je graad-limieten' })
      continue
    }
    const stats = padStats(g, r.codes, profiel, { extraM: (a.nd || 0) + (b.nd || 0) })
    const alt = alternatieven ? wandelAlternatief(g, profiel, r.codes) : null
    let altInfo = null
    if (alt) {
      const s = padStats(g, alt.alt.codes, profiel, { extraM: (a.nd || 0) + (b.nd || 0) })
      altInfo = { codes: alt.alt.codes, soort: alt.soort, stats: s, verschil: { uren: s.uren - stats.uren, op: s.op - stats.op, afstand: s.afstand - stats.afstand }, stuk: alt.stuk }
    }
    etappes.push({ nr: i, van: a, naar: b, codes: r.codes, stats, segmenten: padSegmenten(g, r.codes), ingangen: ferrataIngangen(g, r.codes), alt: altInfo, vias: vias.length })
  }
  const goed = etappes.filter((e) => e.stats)
  const totaal = {
    dagen: etappes.length,
    afstand: goed.reduce((s, e) => s + e.stats.afstand, 0),
    op: goed.reduce((s, e) => s + e.stats.op, 0),
    af: goed.reduce((s, e) => s + e.stats.af, 0),
    uren: goed.reduce((s, e) => s + e.stats.uren, 0),
    hoogste: goed.length ? Math.max(...goed.map((e) => e.stats.hoogste ?? 0)) : null,
    maxFerrata: goed.reduce((m, e) => (e.stats.maxFerrata != null && (m == null || e.stats.maxFerrata > m) ? e.stats.maxFerrata : m), null),
    ferrataDagen: goed.filter((e) => e.stats.ferrata).length,
    onbekendeGraad: goed.some((e) => e.stats.ferrataOnbekend),
  }
  return { etappes, totaal, ontbreekt }
}

/** Gegevens voor GPX: per dag een lijn en waypoints. */
export function gpxDagen(g, tocht) {
  const dagen = []
  tocht.etappes.forEach((e, i) => {
    if (!e.codes) return
    const wp = []
    const punt = (p, sym) => p && wp.push({ naam: p.naam, lon: p.lon, lat: p.lat, hoogte: p.hut?.hoogte ?? null, omschrijving: p.hut ? hutOmschrijving(p.hut) : '', sym })
    punt(e.van, e.van.hut ? 'Lodge' : 'Flag, Green')
    punt(e.naar, e.naar.hut ? 'Lodge' : 'Flag, Red')
    for (const f of e.ingangen) {
      const g1 = f.rang == null ? 'graad onbekend' : `graad ${ferrataLabel(f.rang)}`
      wp.push({ naam: `Instap ${f.naam || 'via ferrata'}`, lon: f.lon, lat: f.lat, hoogte: f.hoogte, omschrijving: `Via ferrata, ${g1}. Klettersteigset, helm en zekering nodig.`, sym: 'Danger Area' })
      if (f.uit) wp.push({ naam: `Einde ${f.naam || 'via ferrata'}`, lon: f.uit.lon, lat: f.uit.lat, hoogte: f.uit.hoogte, omschrijving: 'Einde van de beveiligde route.', sym: 'Flag, Blue' })
    }
    dagen.push({ naam: `Dag ${i + 1}: ${e.van.naam} → ${e.naar.naam}`, lijn: padLijn(g, e.codes), waypoints: wp })
  })
  return dagen
}

function hutOmschrijving(h) {
  const d = []
  if (h.hoogte != null) d.push(`${h.hoogte} m`)
  if (h.capaciteit) d.push(`${h.capaciteit} slaapplaatsen`)
  if (h.contact?.tel) d.push(`tel ${h.contact.tel}`)
  if (h.contact?.web) d.push(h.contact.web)
  return d.join(' · ')
}

/** Het hoogteprofiel van één etappe (zie etappe.js). */
export const etappeProfiel = (g, e) => (e.codes ? padProfiel(g, e.codes) : [])

/** Een grove schatting van de tijd zonder paden: alleen voor tooltips tijdens het slepen. */
export const luchtlijnUren = (afstandM) => uren(afstandM * 1.3, 0, 0)
