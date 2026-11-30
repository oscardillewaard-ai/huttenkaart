// Een tocht is een PLAN (start, hutten in volgorde, eind, en per etappe optionele via-punten) plus een PROFIEL
// (graden, liften, gletsjer). Alles wordt daaruit steeds opnieuw uitgerekend op de tegelgraaf: het plan bevat
// alleen hut-id's en coördinaten, nooit boog-nummers, zodat een nieuwe datarelease een opgeslagen tocht niet breekt.
import { boogToegestaan, STANDAARD_PROFIEL } from './graaf.js'
import { padLijn, padProfiel, padSegmenten, padStats, routeVia, wandelAlternatief } from './etappe.js'
import { F_ONBEKEND, rangVanCode, ferrataLabel } from './graad.js'
import { dagtochten } from './ontdek.js'
import { ferrataTijd, liftOptie, lunchstops, topUitstappen } from './reis.js'
import { openInPeriode, sneeuwRisico } from './seizoen.js'

const plusDagen = (iso, n) => { if (!iso) return null; const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

/**
 * Van een planpunt naar een routeerbaar punt {n, gd, naam, lon, lat, id, hut?, toegang?}, of null.
 * @param {{hutten:Map, punten:Map}} data
 */
export function maakPunt(g, data, p) {
  if (!p) return null
  if (p.type === 'hut') {
    const h = data.hutten.get(p.id)
    if (!h) return null
    const n = h.g ? g.knoopBij(h.g) : -1
    if (n < 0) return null
    return { n, gd: h.gd || 0, naam: h.naam, lon: h.lon, lat: h.lat, id: h.id, hut: h }
  }
  const q = p.id ? data.punten.get(p.id) : null
  const xy = q?.g || p.g
  if (xy) {
    const n = g.knoopBij(xy)
    if (n >= 0) return { n, gd: q?.gd || 0, naam: p.naam || q?.naam, lon: p.lon ?? q.lon, lat: p.lat ?? q.lat, id: p.id || null, toegang: q || p }
  }
  const s = g.dichtstbijzijndeKnoop(p.lon, p.lat, { straalM: 1500 })
  if (!s) return null
  return { n: s.n, gd: Math.round(s.d), naam: p.naam || 'Punt op de kaart', lon: p.lon, lat: p.lat, id: null }
}

export function planPunten(g, data, plan) {
  const lijst = []
  if (plan.start) lijst.push(plan.start)
  for (const id of plan.huts || []) lijst.push({ type: 'hut', id })
  if (plan.eind) lijst.push(plan.eind)
  return lijst.map((p) => maakPunt(g, data, p))
}

/** Ferrata-stukken op een pad (in looprichting), met instap/uitstap en het ferrata-id uit de pipeline. */
export function ferrataIngangen(g, codes) {
  const uit = []
  let huidig = null
  for (const c of codes) {
    const e = c >> 1
    const f = g.E.f[e] <= 2 ? 0 : g.E.f[e] // gezekerd pad (graad 0 / 0+) is geen ferrata
    if (f) {
      const pts = g.punten(c)
      const fid = g.E.fr ? g.E.fr[e] - 1 : -1
      if (!huidig || (fid >= 0 && huidig.fid >= 0 && fid !== huidig.fid)) {
        huidig = { fid, lon: pts[0][0], lat: pts[0][1], hoogte: pts[0][2], naam: g.naam(e), rang: f === F_ONBEKEND ? null : rangVanCode(f), onbekend: f === F_ONBEKEND, m: 0, op: 0, af: 0, uit: null }
        uit.push(huidig)
      }
      const [o, a] = g.opAf(c)
      huidig.m += g.E.l[e]
      huidig.op += o
      huidig.af += a
      huidig.uit = { lon: pts.at(-1)[0], lat: pts.at(-1)[1], hoogte: pts.at(-1)[2] }
      const r = f === F_ONBEKEND ? null : rangVanCode(f)
      if (f === F_ONBEKEND) huidig.onbekend = true
      if (r != null && (huidig.rang == null || r > huidig.rang)) huidig.rang = r
      if (!huidig.naam) huidig.naam = g.naam(e)
    } else huidig = null
  }
  return uit.filter((x) => x.m >= 30)
}

/**
 * Rekent alle etappes en nachten van een tocht uit.
 * @param {object} extra  {eten:[], toppen:[], ferratas:[] (uit ferratas.json), periode:{van}, details:boolean}
 */
export function berekenTocht(g, data, plan, profiel = STANDAARD_PROFIEL, extra = {}) {
  const { eten = [], toppen = [], ferratas = [], periode = null, details = true } = extra
  const punten = planPunten(g, data, plan)
  const ontbreekt = []
  const etappes = []
  const hutKand = [...data.hutten.values()].filter((h, i, a) => h.bemand && h.g && a.indexOf(h) === i).map((h) => ({ ...h, n: g.knoopBij(h.g) })).filter((h) => h.n >= 0)
  const lunchKand = [...eten.map((e) => ({ ...e, n: e.g ? g.knoopBij(e.g) : -1 })), ...hutKand]
  const topKand = toppen.map((t) => ({ ...t, n: t.g ? g.knoopBij(t.g) : -1 })).filter((t) => t.n >= 0)
  for (let i = 0; i < punten.length - 1; i++) {
    const a = punten[i]
    const b = punten[i + 1]
    const datum = plusDagen(periode?.van, i)
    if (!a || !b) {
      ontbreekt.push(!a ? 'startpunt' : 'volgend punt')
      etappes.push({ nr: i, datum, van: a, naar: b, fout: 'Punt niet aan een pad te koppelen (geen routedata in dit gebied?)' })
      continue
    }
    const vias = (plan.vias?.[i] || [])
      .map(([lon, lat]) => g.dichtstbijzijnde(lon, lat, { straalM: 350, toegestaan: (e) => boogToegestaan(g, e, profiel) }))
      .filter(Boolean)
      .map((v) => ({ e: v.e }))
    const r = routeVia(g, profiel, a.n, b.n, vias)
    if (!r) {
      etappes.push({ nr: i, datum, van: a, naar: b, fout: 'Geen route binnen je graad-limieten' })
      continue
    }
    const extraM = (a.gd || 0) + (b.gd || 0)
    const stats = padStats(g, r.codes, profiel, { extraM })
    const etappe = { nr: i, datum, van: a, naar: b, codes: r.codes, stats, segmenten: padSegmenten(g, r.codes), ingangen: ferrataIngangen(g, r.codes), vias: vias.length }
    if (details) {
      const alt = wandelAlternatief(g, profiel, r.codes)
      if (alt) {
        const s = padStats(g, alt.alt.codes, profiel, { extraM })
        etappe.alt = { codes: alt.alt.codes, soort: alt.soort, stats: s, verschil: { uren: s.uren - stats.uren, op: s.op - stats.op, afstand: s.afstand - stats.afstand }, lijn: padLijn(g, alt.alt.vervang).map((q) => [q[0], q[1]]) }
      }
      // Doorgang-ferrata's: met volle rugzak, nodig om verder te komen (tenzij er een wandelalternatief is)
      etappe.doorgang = etappe.ingangen.map((x) => {
        const f = x.fid >= 0 ? ferratas[x.fid] : null
        return {
          ...x, ferrata: f ? { naam: f.naam, origineel: f.origineel, rang: f.rang, lengte: f.lengte, hm: f.hm, instap: f.instap, uitstap: f.uitstap, web: f.web, ladders: f.ladders } : null,
          tijd: f ? ferrataTijd(f) : null,
          label: ferrataLabel(x.rang),
          wandelAlternatief: etappe.alt?.soort === 'ferrata' ? { uren: etappe.alt.verschil.uren, op: etappe.alt.verschil.op } : null,
        }
      })
      // Graad-advies: wordt de etappe met één stap zwaarder veel korter? Dan zeggen we dat (bijv. T4-limiet terwijl de
      // klassieke route over een T5-scharte loopt en de T4-route een omweg door het dal is).
      for (const [tekst, ruimer] of [[`T${profiel.maxSac + 1}`, profiel.maxSac < 6 ? { ...profiel, maxSac: profiel.maxSac + 1 } : null], ['ferrata A', profiel.modus === 'wandel' ? { ...profiel, modus: 'combi', maxFerrata: 1 } : null]]) {
        if (!ruimer || etappe.advies) continue
        const r2 = routeVia(g, ruimer, a.n, b.n, [])
        if (!r2) continue
        const s2 = padStats(g, r2.codes, ruimer, { extraM })
        if ((s2.uren < stats.uren * 0.75 && stats.uren - s2.uren > 1) || (s2.afstand < stats.afstand * 0.6 && stats.uren - s2.uren > 0.5)) etappe.advies = { tekst, uren: s2.uren, afstand: s2.afstand, op: s2.op, nu: stats.uren }
      }
      etappe.lunch = lunchstops(g, r.codes, lunchKand, profiel, { uitsluiten: [a.id, b.id].filter(Boolean) })
      const lift = liftOptie(g, a.n, b.n, profiel, stats, { extraM })
      if (lift) etappe.lift = { ...lift, codes: undefined, lijn: padLijn(g, lift.codes).map((q) => [q[0], q[1]]) }
      etappe.profiel = padProfiel(g, r.codes)
      etappe.sneeuw = datum ? sneeuwRisico(etappe.profiel, datum) : null
      const langs = [...new Set(r.codes.map((c) => g.van(c)))]
      etappe.toppen = topUitstappen(g, langs.filter((_, k) => k % 3 === 0), topKand, profiel, { maxUren: 1.25, aantal: 2, minWinst: 100 })
      // Toppen die je via een via-punt al meeneemt: apart tonen (met "weer weglaten"), niet meer als omweg
      etappe.toppenMee = (plan.vias?.[i] || []).map((v) => {
        const t = topKand.find((x) => { const q = g.lonlat(x.n); return Math.abs(q[0] - v[0]) < 1e-4 && Math.abs(q[1] - v[1]) < 1e-4 })
        return t && { naam: t.naam, hoogte: t.hoogte, lon: t.lon, lat: t.lat, via: v }
      }).filter(Boolean)
      etappe.toppen = etappe.toppen.filter((t) => !etappe.toppenMee.some((m) => m.naam === t.naam))
    }
    etappes.push(etappe)
  }
  // Nachten: hut, datum, open in de periode, ferrata-extra's en toppen vanaf de hut
  const nachten = []
  const doorgangIds = new Set(etappes.flatMap((e) => (e.ingangen || []).map((x) => x.fid)).filter((x) => x >= 0))
  for (let i = 0; i < (plan.huts || []).length; i++) {
    const p = punten[plan.start ? i + 1 : i]
    if (!p?.hut) { nachten.push({ nr: i, fout: 'hut niet gevonden' }); continue }
    const datum = plusDagen(periode?.van, i)
    const nacht = { nr: i, hutId: p.hut.id, datum, open: datum ? openInPeriode(p.hut.seizoen, datum) : null }
    if (details) {
      const hutPunt = { n: p.n, nd: p.gd, gd: p.gd }
      nacht.extra = profiel.modus === 'wandel' ? [] : dagtochten(g, hutPunt, profiel, { maxUren: 7 })
        .filter((d) => !d.grensOverschreden && !doorgangIds.has(d.fid))
        .slice(0, 3)
        .map(({ codes, ...d }) => ({ ...d, lijn: padLijn(g, codes).map((q) => [q[0], q[1]]), ferrata: d.fid >= 0 ? ferratas[d.fid] || null : null }))
      nacht.toppen = topUitstappen(g, [p.n], topKand, profiel, { maxUren: 3.5, aantal: 3 })
    }
    nachten.push(nacht)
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
    gletsjer: goed.some((e) => e.stats.gletsjerM > 25),
  }
  return { etappes, nachten, totaal, ontbreekt }
}

/** Gegevens voor GPX: per dag een lijn en waypoints (hutten, ferrata-instappen/-uitstappen, lunchstops). */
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
      wp.push({ naam: `Instap ${f.naam || 'via ferrata'}`, lon: f.lon, lat: f.lat, hoogte: f.hoogte, omschrijving: `Via ferrata (doorgang), ${g1}. Klettersteigset, helm en handschoenen.`, sym: 'Danger Area' })
      if (f.uit) wp.push({ naam: `Uitstap ${f.naam || 'via ferrata'}`, lon: f.uit.lon, lat: f.uit.lat, hoogte: f.uit.hoogte, omschrijving: 'Einde van de beveiligde route.', sym: 'Flag, Blue' })
    }
    for (const l of e.lunch || []) wp.push({ naam: `Lunch: ${l.naam}`, lon: l.lon, lat: l.lat, hoogte: null, omschrijving: l.omweg ? `${l.omweg} min van de route` : 'aan de route', sym: 'Restaurant' })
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

export const etappeProfiel = (g, e) => (e.codes ? padProfiel(g, e.codes) : [])
