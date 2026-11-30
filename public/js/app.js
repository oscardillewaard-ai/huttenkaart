// Huttenkaart: de hoofd-controller. Rekenen gebeurt in de worker (rekenkern.js), tekenen in kaart.js en
// schermen.js; dit bestand verbindt ze en beheert de staat (opslag volgens de Tarapp-afspraken in store.js).
import { AlpenData } from './data.js'
import { maakKaart } from './kaart.js'
import { maakRekenaar } from './rekenaar.js'
import { laad, bewaar, laadSync, bewaarSync } from './store.js'
import { schoonProfiel, schoonPlan, schoonOpties } from './validate.js'
import { importeer } from './merge.js'
import { ronde, nieuweCode, maakKoppel, leesKoppel, PEIL_MS, BUNDEL_MS } from './sync.js'
import { registreer, nuBijwerken } from './updates.js'
import { APP_VERSION, CHANGELOG } from './versie.js'
import { maakGpx, gpxBestandsnaam } from './gpx.js'
import { boekingInfo, tijdlijn } from './boeking.js'
import { kostenRaming } from './kosten.js'
import { ovReis, plandatum, taxiIndicatie } from './terugweg.js'
import { gidsHtml } from './gids.js'
import { ferrataTijd } from './reis.js'
import { tijdTekst } from './tijd.js'
import * as Sch from './schermen.js'
import { regioCijfers, regioToppen, regioVlakken } from './regios.js'
import { bboxRond } from './data.js'

const $ = (s) => document.querySelector(s)
const nu = () => Date.now()
const nieuwId = () => 't' + nu().toString(36) + Math.random().toString(36).slice(2, 6)
const register = (w) => ({ w, t: nu() })
const haalJson = async (pad) => { const r = await fetch(pad); if (!r.ok) throw new Error(`${pad}: ${r.status}`); return r.json() }

// ---------------- Staat ----------------
const { staat: S, nieuw: eersteStart } = laad()
S.apparaat.opties = schoonOpties(S.apparaat.opties)
let syncCfg = laadSync()
const rek = maakRekenaar()
let kaart = null
let D = null // AlpenData in de hoofdthread (kaart, details)
let regios = []
let boekLijst = { systemen: {}, hutten: {} }
let tab = 'plan'
let bezig = false
let voorstellen = null
let voorstelActief = null // gekozen voorstel in de lijst (op de kaart benadrukt)
let voorstelLicht = null // voorstel of dag onder de muis
let dagLicht = null
let formOpen = true // formulier tonen in plaats van de voorstellen
let gekozenStart = null
let landFilter = ''
let regioKleur = 'gebied'
let vlakken = new Map() // id → {ring, kleur, buren}: gebieden als puzzelstukken
const regioStat = new Map() // id → cijfers (hutten, ferrata's)
const regioTop = new Map() // id → toppen (lazy, uit de punttegels)
let huidig = null // {id, naam, plan, profiel, periode, vorm, opgeslagen}
let berekend = null
let actief = null
let detail = null
let terug = null
const vergelijkSet = new Set()
let syncStatus = ''
let syncServer = null
let syncTimer = null

// ---------------- Hulpjes ----------------
function toast(tekst, ms = 3500, actie = null) {
  const el = $('#toast')
  el.textContent = tekst
  if (actie) {
    const b = document.createElement('button')
    b.textContent = actie.tekst
    b.addEventListener('click', () => { el.hidden = true; actie.fn() })
    el.append(b)
  }
  el.hidden = false
  clearTimeout(toast.t)
  toast.t = setTimeout(() => (el.hidden = true), ms)
}
const status = (t) => { $('#status').textContent = t || '' }
function opslaan() {
  bewaar(S, () => toast('Opslaan lukt niet (opslag vol?). Maak een back-up onder Meer.'))
  planSync()
}
const netwerkProfiel = (p) => (p.modus === 'wandel' ? (p.maxSac <= 3 ? 'wandel-t3' : 'wandel-t4') : (p.maxFerrata ?? 3) <= 3 ? 'ferrata-c' : 'ferrata-d')

// ---------------- Tabs en panelen ----------------
function gaNaarTab(t) {
  tab = t
  for (const b of document.querySelectorAll('#kop .tabs button')) { if (b.dataset.tab === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current') }
  renderLinks()
}

const aantalOpgeslagen = () => Object.values(S.tochten).filter((t) => !t.weg).length
const regioNaam = () => (regios.find((r) => r.id === S.apparaat.opties.regio) || regios[0])?.naam || ''
const heeftVoorstellen = () => !!voorstellen?.tochten?.length

function renderLinks() {
  const el = $('#links-inhoud')
  if (tab === 'plan') {
    const crit = Sch.criteriaHtml({ opties: S.apparaat.opties, profiel: S.apparaat.profiel, regioNaam: regioNaam(), start: gekozenStart })
    if (bezig) el.innerHTML = crit + Sch.zoekenHtml(gekozenStart ? gekozenStart.naam : regioNaam())
    else if (voorstellen && !formOpen) el.innerHTML = crit + Sch.voorstellenHtml(voorstellen, { actief: voorstelActief, maxUur: S.apparaat.opties.maxUurPerDag })
    else {
      el.innerHTML = Sch.planFormulier({ opties: S.apparaat.opties, profiel: S.apparaat.profiel, regios, start: gekozenStart, bezig, aantalVoorstellen: heeftVoorstellen() ? voorstellen.tochten.length : 0, land: landFilter, cijfers: regioStat.get(S.apparaat.opties.regio), toppen: regioTop.get(S.apparaat.opties.regio), regioKleur })
      laadToppen([S.apparaat.opties.regio])
    }
  } else if (tab === 'tocht') {
    el.innerHTML = Sch.tochtHtml({ naam: huidig?.naam, berekend, plan: huidig?.plan, opgeslagen: huidig?.opgeslagen, periode: huidig?.periode, actief, vorm: huidig?.vorm, terug, aantalVoorstellen: heeftVoorstellen() && huidig?.uitVoorstel != null ? voorstellen.tochten.length : 0, aantalOpgeslagen: aantalOpgeslagen() })
  } else {
    const lijst = Object.values(S.tochten).filter((t) => !t.weg).map((t) => ({ id: t.id, naam: t.v.naam.w, huts: t.v.plan.w.huts.length, periode: t.v.periode?.w?.van, vorm: t.v.vorm?.w })).sort((a, b) => a.naam.localeCompare(b.naam))
    el.innerHTML = `<h2>Mijn tochten</h2>${Sch.tochtenLijstHtml(lijst, vergelijkSet)}`
  }
  const teller = $('#tocht-teller')
  teller.hidden = !huidig
  if (huidig) { teller.textContent = String(huidig.plan.huts.length + 1); teller.title = `${huidig.plan.huts.length + 1} dagen${huidig.opgeslagen ? '' : ', niet opgeslagen'}` }
  // Het gekozen voorstel of de actieve dag in beeld houden
  el.querySelector('.voorstel--actief, .blok--actief')?.scrollIntoView?.({ block: 'nearest' })
  syncKaart()
}

// ---------------- Gebieden kiezen op de kaart ----------------
// Puzzelkleuren (buren nooit gelijk) en, voor de cijfers, koele kleuren die afsteken tegen het bruine reliëf
const PUZZEL = ['#e4572e', '#f3a712', '#2e86ab', '#5aa469', '#a05195', '#f2d43d']
const REGIO_KLEUR = { ferrata: '#5b2a86', hutten: '#1f5fa8', toppen: '#0f6b6b' }
function regioLijst() {
  const zicht = regios.filter((r) => !landFilter || r.land === landFilter)
  const waarde = (r) => (regioKleur === 'hutten' ? regioStat.get(r.id)?.huttenDichtheid : regioKleur === 'toppen' ? regioTop.get(r.id)?.toppenDichtheid : regioStat.get(r.id)?.ferrataDichtheid) ?? null
  const max = Math.max(1e-9, ...zicht.map(waarde).filter((x) => x != null))
  return regios.map((r) => {
    const v = vlakken.get(r.id)
    const w = waarde(r) == null ? 0 : waarde(r) / max
    const puzzel = regioKleur === 'gebied'
    return { ...r, ring: v?.ring, vulkleur: puzzel ? PUZZEL[(v?.kleur ?? 0) % PUZZEL.length] : REGIO_KLEUR[regioKleur], vulOpacity: puzzel ? 0.45 : 0.12 + 0.6 * w, gedimd: !!landFilter && r.land !== landFilter, info: Sch.regioTipHtml(r, regioStat.get(r.id), regioTop.get(r.id)) }
  })
}
/** Toppen per gebied staan in de punttegels: pas laden als ze nodig zijn (gekozen gebied, of kleuren op toppen). */
let toppenBezig = false
async function laadToppen(ids) {
  const todo = ids.filter((id) => id && !regioTop.has(id))
  if (!todo.length || toppenBezig || !D) return
  toppenBezig = true
  try {
    for (const id of todo) {
      const r = regios.find((x) => x.id === id)
      if (!r) continue
      const pt = await D.puntenIn(bboxRond(r.lon, r.lat, r.km))
      regioTop.set(id, regioToppen(r, pt.toppen))
    }
  } catch (e) { console.warn('toppen', e) }
  toppenBezig = false
  // Alleen het infokaartje en de kaart bijwerken: het formulier opnieuw tekenen zou een klik of invoer onderbreken
  const info = $('#plan-form .regio-info')
  const r = regios.find((x) => x.id === S.apparaat.opties.regio)
  if (info && r) info.outerHTML = Sch.regioKaartHtml(r, regioStat.get(r.id), regioTop.get(r.id))
  syncKaart()
}
/** Ingevulde (nog niet verstuurde) waarden bewaren voordat het formulier opnieuw getekend wordt. */
function bewaarFormulier() {
  if (!$('#plan-form')) return
  const { o, p } = leesFormulier()
  S.apparaat.opties = o
  S.apparaat.profiel = p
}
function kiesRegio(id) {
  const r = regios.find((x) => x.id === id)
  if (!r) return
  bewaarFormulier()
  S.apparaat.opties = { ...S.apparaat.opties, regio: id }
  gekozenStart = null
  formOpen = true
  if (tab !== 'plan') gaNaarTab('plan')
  kaart.passend(bboxRond(r.lon, r.lat, r.km))
  renderLinks()
}

/** Wat de kaart toont volgt de staat: voorstellen onder Plannen, anders de open tocht. */
function syncKaart() {
  if (!kaart) return
  const metVoorstellen = tab === 'plan' && heeftVoorstellen() && !formOpen
  kaart.tekenVoorstellen(metVoorstellen ? voorstellen.tochten : null, { actief: voorstelActief, licht: voorstelLicht })
  kaart.tekenTocht(!metVoorstellen && berekend ? berekend : null, { actief: dagLicht ?? actief })
  kaart.zetFocus(metVoorstellen || !!berekend)
  // Gebieden om uit te kiezen: alleen bij het formulier (nog niets gezocht of "Wijzig")
  const kiezen = tab === 'plan' && !bezig && !metVoorstellen && !gekozenStart && regioStat.size
  kaart.tekenRegios(kiezen ? regioLijst() : null, { actief: S.apparaat.opties.regio })
  $('#legenda').innerHTML = Sch.legendaHtml({ hutten: !!S.apparaat.lagen.hutten, ferrata: !!S.apparaat.lagen.ferrata, tocht: !metVoorstellen && !!berekend, voorstellen: metVoorstellen ? voorstellen.tochten.length : 0, gebieden: kiezen ? { kleur: REGIO_KLEUR[regioKleur] || PUZZEL[0], wat: { ferrata: 'ferrata\'s', hutten: 'bemande hutten', toppen: 'toppen' }[regioKleur] || null } : null })

}

function toonDetail(d) {
  detail = d
  const el = $('#rechts')
  if (!d) { el.hidden = true; kaart?.markeer(null); return kaart?.ververs() }
  const wasVerborgen = el.hidden
  el.hidden = false
  $('#rechts-titel').textContent = d.titel
  $('#rechts-inhoud').innerHTML = d.html
  $('#rechts').scrollTop = 0
  // Bladeren tussen dagen (etappe) of nachten (hut in de tocht)
  const nav = navigatie()
  $('#rechts-nav').hidden = !nav
  if (nav) {
    $('#rechts-vorige').disabled = !nav.vorige
    $('#rechts-volgende').disabled = !nav.volgende
    $('#rechts-vorige').title = `Vorige ${nav.wat} (←)`
    $('#rechts-volgende').title = `Volgende ${nav.wat} (→)`
    $('#rechts-vorige').setAttribute('aria-label', `Vorige ${nav.wat}`)
    $('#rechts-volgende').setAttribute('aria-label', `Volgende ${nav.wat}`)
  }
  if (wasVerborgen) kaart?.ververs()
}

/** Op de telefoon ligt het detailvenster over de kaart: inzoomen op het deel dat zichtbaar blijft. */
function vrijeKaart() {
  const r = $('#rechts')
  if (r.hidden || getComputedStyle(r).position !== 'fixed') return {}
  const over = $('#midden').getBoundingClientRect().bottom - r.getBoundingClientRect().top
  return over > 0 ? { paddingTopLeft: [24, 24], paddingBottomRight: [24, over + 24] } : {}
}

function navigatie() {
  if (detail?.soort === 'etappe' && berekend) return { wat: 'dag', vorige: detail.i > 0, volgende: detail.i < berekend.etappes.length - 1 }
  if (detail?.soort === 'hut' && huidig) {
    const i = huidig.plan.huts.indexOf(detail.id)
    if (i >= 0) return { wat: 'nacht', vorige: i > 0, volgende: i < huidig.plan.huts.length - 1 }
  }
  return null
}

/** ← en → (en de knoppen in de detailkop): vorige/volgende dag, nacht of voorstel. */
function stap(r) {
  if (detail?.soort === 'etappe' && berekend) {
    const j = detail.i + r
    if (j >= 0 && j < berekend.etappes.length) toonEtappe(j)
    return
  }
  if (detail?.soort === 'hut' && huidig) {
    const i = huidig.plan.huts.indexOf(detail.id)
    const j = i + r
    if (i >= 0 && j >= 0 && j < huidig.plan.huts.length) toonHut(huidig.plan.huts[j])
    if (i >= 0) return
  }
  if (tab === 'plan' && heeftVoorstellen() && !formOpen) {
    const n = voorstellen.tochten.length
    toonVoorstel(voorstelActief == null ? (r > 0 ? 0 : n - 1) : (voorstelActief + r + n) % n)
    return
  }
  if (tab === 'tocht' && berekend) toonEtappe(actief == null ? (r > 0 ? 0 : berekend.etappes.length - 1) : Math.max(0, Math.min(berekend.etappes.length - 1, actief + r)))
}

function open(titel, html) {
  $('#dialoog-titel').textContent = titel
  $('#dialoog-inhoud').innerHTML = html
  $('#dialoog').hidden = false
}
const sluitDialoog = () => { $('#dialoog').hidden = true }

// ---------------- Plannen ----------------
function leesFormulier() {
  const f = new FormData($('#plan-form'))
  const g = (k) => f.get(k)
  const o = schoonOpties({ ...S.apparaat.opties, dagen: +g('dagen'), maxUurPerDag: +g('maxUurPerDag'), maxHmPerDag: +g('maxHmPerDag'), maxHoogte: +g('maxHoogte'), vorm: g('vorm'), onbemand: !!g('onbemand'), van: g('van') || null, regio: g('regio') === '_start' ? S.apparaat.opties.regio : g('regio') })
  const modus = g('modus')
  const p = schoonProfiel({ ...S.apparaat.profiel, modus, maxFerrata: modus === 'wandel' ? null : +(g('maxFerrata') ?? 3), maxSac: +g('maxSac'), liften: !!g('liften'), gletsjer: !!g('gletsjer'), asfaltMijden: !!g('asfaltMijden'), ferrataKeuze: g('ferrataKeuze') ?? S.apparaat.profiel.ferrataKeuze, toppen: g('toppen') || '0', ferrataVoorkeur: undefined, gezekerd: !!g('gezekerd'), onbekendFerrata: g('onbekendFerrata') || 'nee', tempo: +g('tempo') || 1 })
  if (modus !== 'wandel' && p.maxFerrata == null) p.maxFerrata = 3
  return { o, p, regioKeuze: g('regio') }
}

async function maakTochten() {
  const { o, p, regioKeuze } = leesFormulier()
  S.apparaat.opties = o
  S.apparaat.profiel = p
  opslaan()
  const regio = regios.find((r) => r.id === o.regio) || regios[0]
  const waar = regioKeuze === '_start' && gekozenStart ? { lon: gekozenStart.lon, lat: gekozenStart.lat } : { lon: regio.lon, lat: regio.lat, km: regio.km }
  bezig = true
  voorstellen = null
  voorstelActief = null
  voorstelLicht = null
  formOpen = false
  toonDetail(null)
  renderLinks()
  status('Tochten zoeken…')
  try {
    const opts = { ...o, periode: o.van ? { van: o.van, tot: plusDagen(o.van, o.dagen - 1) } : null }
    voorstellen = await rek.genereer({ waar, opts, profiel: p, startVast: regioKeuze === '_start' ? gekozenStart : null, graden: S.apparaat.graden })
    const omvang = kaart.omvang(voorstellen.tochten.flatMap((t) => t.etappes.map((e) => e.lijn || [])))
    if (omvang || voorstellen.bbox) kaart.passend(omvang || voorstellen.bbox)
  } catch (e) {
    console.error(e)
    const netwerk = !navigator.onLine || /fetch|network|load|laden/i.test(e.message)
    voorstellen = { fout: netwerk ? 'De kaartgegevens voor dit gebied konden niet laden. Ben je offline? Gebieden die je eerder opende, werken meestal ook zonder internet.' : `Er ging iets mis bij het doorrekenen (${e.message}).` }
  }
  bezig = false
  status('')
  renderLinks()
  if (heeftVoorstellen()) $('#links-inhoud .voorstellen-kop h2')?.focus?.()
}

/** Voorstel in de lijst kiezen: uitklappen en op de kaart benadrukken (zonder de lijst te verlaten). */
function toonVoorstel(i, { zoom = true } = {}) {
  voorstelActief = i
  voorstelLicht = null
  renderLinks()
  const t = voorstellen.tochten[i]
  const omvang = kaart.omvang(t.etappes.map((e) => e.lijn || []))
  if (zoom && omvang) kaart.passend(omvang)
}

const plusDagen = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

function kiesVoorstel(i) {
  const t = voorstellen.tochten[i]
  const regio = regios.find((r) => r.id === S.apparaat.opties.regio)
  const naam = `${regio && !gekozenStart ? regio.naam : t.plan.start?.naam || 'Tocht'} · ${t.etappes.length} dagen`
  huidig = { id: null, naam, plan: schoonPlan(t.plan), profiel: { ...S.apparaat.profiel }, periode: { van: S.apparaat.opties.van }, vorm: t.vorm, opgeslagen: false, uitVoorstel: i, toppenTeDoen: true }
  voorstelActief = i
  terug = null
  actief = null
  berekend = null
  sluitDialoog()
  toonDetail(null)
  gaNaarTab('tocht')
  herbereken({ zoom: true })
}

// ---------------- Tocht uitrekenen en tonen ----------------
let rekenTeller = 0
async function herbereken({ zoom = false } = {}) {
  if (!huidig) return
  const mijn = ++rekenTeller
  berekend = null
  renderLinks()
  status('Tocht uitrekenen…')
  try {
    const r = await rek.bereken({ plan: huidig.plan, profiel: huidig.profiel, periode: huidig.periode?.van ? huidig.periode : null, graden: S.apparaat.graden })
    if (mijn !== rekenTeller) return
    r._landen = {}
    for (const e of r.etappes) if (e.naar?.hut) r._landen[e.naar.id] = D.hutMap.get(e.naar.id)?.land || 'ALLE'
    berekend = r
    const omvang = kaart.omvang(r.etappes.map((e) => e.lijn || []))
    if (zoom && (omvang || r.bbox)) kaart.passend(omvang || r.bbox)
  } catch (e) {
    console.error(e)
    toast(`Uitrekenen mislukt: ${e.message}`)
  }
  status('')
  renderLinks()
  if (detail?.soort === 'etappe' && berekend?.etappes[detail.i]) toonEtappe(detail.i)
  else if (detail?.soort === 'hut' && berekend) toonHut(detail.id)
  if (berekend && huidig?.toppenTeDoen) { huidig.toppenTeDoen = false; toppenAutomatisch() }
}

function toonEtappe(i) {
  if (tab !== 'tocht') gaNaarTab('tocht')
  actief = i
  dagLicht = null
  const e = berekend.etappes[i]
  toonDetail({ soort: 'etappe', i, titel: `Dag ${i + 1}: ${e.van?.naam || '?'} → ${e.naar?.naam || '?'}`, html: Sch.etappeHtml(e, i, { n: berekend.etappes.length, nacht: berekend.nachten[i], vias: huidig.plan.vias?.[i] || [] }) })
  if (e.lijn?.length) {
    const xs = e.lijn.map((q) => q[0]); const ys = e.lijn.map((q) => q[1])
    kaart.passend([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], vrijeKaart())
  }
  renderLinks()
}

function toonHut(id) {
  const h = D.hutMap.get(id)
  if (!h) return
  const i = huidig?.plan.huts.indexOf(h.id) ?? -1
  const nacht = i >= 0 && berekend ? berekend.nachten[i] : null
  toonDetail({ soort: 'hut', id: h.id, titel: h.naam, html: Sch.hutHtml(h, { boek: boekingInfo(h, boekLijst, D.index.gebouwd), nacht, bewerk: huidig ? (i >= 0 ? { nacht: i } : bewerkOpties(h)) : null, dagNa: i >= 0 && i + 1 < (berekend?.etappes.length || 0) ? i + 1 : null, vias: i >= 0 ? huidig.plan.vias?.[i + 1] || [] : [] }) })
  kaart.markeer(h.lon, h.lat)
}

// ---------------- Plan aanpassen met een hut van de kaart ----------------
const km = (a, b) => Math.hypot((a.lon - b.lon) * 111.32 * Math.cos((a.lat * Math.PI) / 180), (a.lat - b.lat) * 110.57)
/** Waar een extra hut de kleinste omweg geeft, en welke nachten dichtbij liggen om te vervangen. */
function bewerkOpties(h) {
  const p = huidig.plan
  const hutten = p.huts.map((id) => D.hutMap.get(id))
  const reeks = [p.start, ...hutten, p.eind || p.start]
  let invoeg = null
  for (let k = 0; k + 1 < reeks.length; k++) {
    const a = reeks[k]; const b = reeks[k + 1]
    if (!a || !b) continue
    const omweg = km(a, h) + km(h, b) - km(a, b)
    if (!invoeg || omweg < invoeg.omweg) invoeg = { pos: k, omweg, tussen: `${a.naam || 'start'} en ${b.naam || 'eind'}` }
  }
  if (invoeg && invoeg.omweg > 40) invoeg = null // te ver weg om zinnig in te voegen
  const vervang = hutten.map((x, i) => (x ? { i, naam: x.naam, km: km(x, h) } : null)).filter((x) => x && x.km <= 15).sort((a, b) => a.km - b.km).slice(0, 2)
  return invoeg || vervang.length ? { invoeg, vervang } : null
}

// ---------------- Toppen als omweg ----------------
/** Via-punt op een top in de etappe zetten, op volgorde langs de route (zodat ferrata-via's hun plek houden). */
function viasMetTop(dag, via) {
  const lijn = berekend?.etappes[dag]?.lijn || []
  const plek = (v) => { let best = 0; let d = Infinity; lijn.forEach((q, k) => { const x = (q[0] - v[0]) ** 2 + (q[1] - v[1]) ** 2; if (x < d) { d = x; best = k } }); return best }
  return [...(huidig.plan.vias?.[dag] || []), via].map((v) => ({ v, k: plek(v) })).sort((a, b) => a.k - b.k).map((x) => x.v)
}
const zelfdeVia = (a, b) => Math.abs(a[0] - b[0]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4

/** Na het kiezen van een voorstel: zoveel toppen als gevraagd meenemen, alleen waar de dag binnen je grenzen blijft. */
function toppenAutomatisch() {
  const wens = huidig?.profiel?.toppen
  if (!berekend || !wens || wens === '0') return
  const o = S.apparaat.opties
  const kand = []
  berekend.etappes.forEach((e, dag) => {
    const t = (e.toppen || []).find((x) => x.via && e.stats && e.stats.uren + x.rondUren <= o.maxUurPerDag && e.stats.op + x.op <= o.maxHmPerDag)
    if (t) kand.push({ dag, t })
  })
  const n = wens === 'max' ? kand.length : Number(wens)
  const keuze = kand.sort((a, b) => b.t.score - a.t.score).slice(0, n)
  if (!keuze.length) { toast('Geen top gevonden die nog in je dagen past (uren en hoogtemeters).'); return }
  const nieuw = keuze.map(({ dag, t }) => ({ dag, vias: viasMetTop(dag, t.via) }))
  wijzigPlan((p) => { p.vias = { ...(p.vias || {}) }; for (const x of nieuw) p.vias[x.dag] = x.vias }, `${keuze.length === 1 ? 'Top' : `${keuze.length} toppen`} meegenomen: ${keuze.map(({ dag, t }) => `${t.naam} (dag ${dag + 1})`).join(', ')}${keuze.length < n ? `; meer paste er niet in je dagen` : ''}.`)
}

/** Via-punten horen bij een etappe-nummer: bij een hut erbij of eraf schuiven ze mee, de geraakte etappes vervallen. */
function verschuifVias(vias, pos, soort) {
  const uit = {}
  for (const [k, v] of Object.entries(vias || {})) {
    const j = +k
    if (soort === 'in') { if (j < pos) uit[j] = v; else if (j > pos) uit[j + 1] = v }
    else if (soort === 'uit') { if (j < pos) uit[j] = v; else if (j > pos + 1) uit[j - 1] = v }
    else if (j !== pos && j !== pos + 1) uit[j] = v
  }
  return uit
}

function toonFerrata(fid) {
  const f = D.ferratas[fid]
  if (!f) return
  toonDetail({ soort: 'ferrata', fid, titel: f.naam || 'Via ferrata', html: Sch.ferrataHtml(f, { route: { tijd: ferrataTijd(f) }, eigen: S.apparaat.graden[f.sleutel] ?? null }) })
  if (f.instap) kaart.markeer(f.instap[0], f.instap[1])
}

// ---------------- Tochten bewaren ----------------
function naarOpslag() {
  const t = huidig
  const id = t.id || nieuwId()
  const bestaand = S.tochten[id]
  S.tochten[id] = {
    id, gemaakt: bestaand?.gemaakt || nu(), door: S.apparaat.ik || '',
    v: { naam: register(t.naam), gebied: register(S.apparaat.opties.regio), plan: register(t.plan), profiel: register(t.profiel), notitie: bestaand?.v.notitie || register(''), boek: bestaand?.v.boek || register({}), periode: register(t.periode || { van: null }), vorm: register(t.vorm || 'lus') },
  }
  huidig.id = id
  huidig.opgeslagen = true
  S.apparaat.actieveTocht = id
  opslaan()
}
function vanOpslag(t) {
  return { id: t.id, naam: t.v.naam.w, plan: t.v.plan.w, profiel: t.v.profiel.w, periode: t.v.periode?.w || { van: null }, vorm: t.v.vorm?.w || 'lus', opgeslagen: true }
}
function wijzigPlan(fn, melding = null) {
  const vorig = structuredClone(huidig.plan)
  fn(huidig.plan)
  const bewaarPlan = () => { if (huidig.opgeslagen) { S.tochten[huidig.id].v.plan = register(huidig.plan); opslaan() } }
  bewaarPlan()
  herbereken()
  const doel = huidig // alleen terugzetten op dezelfde tocht (niet als je intussen een andere opende)
  if (melding) toast(melding, 7000, { tekst: 'Ongedaan maken', fn: () => { if (huidig !== doel) return; huidig.plan = vorig; bewaarPlan(); toonDetail(null); herbereken() } })
}

// ---------------- Boekingen, kosten, GPX, gids, terugweg ----------------
function hutRecords() { return (huidig?.plan.huts || []).map((id) => D.hutMap.get(id)).filter(Boolean) }
function boekRijen() { return tijdlijn(hutRecords(), boekLijst, huidig.periode?.van, D.index.gebouwd) }
function kosten() {
  const hutten = hutRecords()
  const start = huidig.plan.start ? { ...huidig.plan.start, land: hutten[0]?.land, kosten: D ? null : null } : null
  const liftRitten = berekend ? berekend.etappes.reduce((s, e) => s + (e.stats?.liften?.length || 0), 0) : 0
  const t = huidig.vorm === 'lineair' && huidig.plan.start && huidig.plan.eind ? { km: taxiIndicatie([huidig.plan.eind.lon, huidig.plan.eind.lat], [huidig.plan.start.lon, huidig.plan.start.lat]).km, soort: terug?.ov?.length ? 'ov' : 'taxi' } : null
  return kostenRaming({ hutten, boeking: hutten.map((h) => boekingInfo(h, boekLijst, D.index.gebouwd)), start, dagen: huidig.plan.huts.length + 1, liftRitten, terug: t }, S.apparaat.kosten)
}
async function zoekTerugweg() {
  const p = huidig.plan
  if (!p.start || !p.eind) return
  const van = [p.eind.lon, p.eind.lat]
  const naar = [p.start.lon, p.start.lat]
  const laatsteDag = huidig.periode?.van ? plusDagen(huidig.periode.van, p.huts.length) : null
  const pd = plandatum(laatsteDag)
  terug = { bezig: true }
  renderLinks()
  const taxi = taxiIndicatie(van, naar)
  try {
    // Eerst naar de auto zelf; vindt de planner niets (te ver van een halte), dan naar de dichtstbijzijnde haltes.
    const pt = await D.puntenIn([naar[0] - 0.04, naar[1] - 0.03, naar[0] + 0.04, naar[1] + 0.03])
    const haltes = pt.toegang.filter((t) => t.soort === 'ov').map((t) => ({ t, d: Math.hypot((t.lon - naar[0]) * 76, (t.lat - naar[1]) * 111) })).filter((x) => x.d < 3).sort((a, b) => a.d - b.d).slice(0, 2)
    let ov = await ovReis(van, naar, pd.datum)
    let lopen = null
    for (const h of haltes) {
      if (ov.length) break
      ov = await ovReis(van, [h.t.lon, h.t.lat], pd.datum)
      if (ov.length) lopen = `Daarna ~${Math.round(h.d * 1.3 * 15)} min lopen van ${h.t.naam} naar de auto (schatting).`
    }
    terug = { ov, datum: pd.datum, vervangend: pd.vervangend, taxi, lopen }
  } catch (e) {
    terug = { ov: null, fout: e.message, datum: pd.datum, taxi }
  }
  renderLinks()
}
function gpxDialoog() {
  if (!berekend?.gpx) return
  open('GPX downloaden', `<p class="klein">Met hutten, ferrata-instappen en -uitstappen en lunchstops als waypoints.</p><div class="rij"><button class="knop" data-actie="gpx-dag" data-dag="all">Hele tocht</button>${berekend.gpx.map((d, i) => `<button class="knop knop--rand" data-actie="gpx-dag" data-dag="${i}">Dag ${i + 1}</button>`).join('')}</div>`)
}
async function deelBestand(naam, tekst, mime) {
  const bestand = new File([tekst], naam, { type: mime })
  const url = URL.createObjectURL(bestand)
  const a = document.createElement('a')
  a.href = url
  a.download = naam
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
function gids() {
  const w = window.open('', '_blank')
  if (!w) { toast('Pop-up geblokkeerd: sta pop-ups toe om de gids te openen.'); return }
  w.document.write(gidsHtml({ naam: huidig.naam, plan: huidig.plan, berekend, periode: huidig.periode, hutMap: D.hutMap, boekRijen: boekRijen(), kosten: kosten(), terug: huidig.vorm === 'lineair' ? terug : null, landen: Object.values(berekend._landen || {}) }))
  w.document.close()
}
async function vergelijk() {
  const lijst = []
  status('Tochten vergelijken…')
  for (const id of vergelijkSet) {
    const t = vanOpslag(S.tochten[id])
    const b = await rek.bereken({ plan: t.plan, profiel: t.profiel, periode: t.periode?.van ? t.periode : null, graden: S.apparaat.graden })
    const vorig = huidig
    huidig = t
    const k = kosten().totaal
    huidig = vorig
    lijst.push({ naam: t.naam, b, kosten: k })
  }
  status('')
  open('Tochten vergelijken', Sch.vergelijkHtml(lijst))
}

// ---------------- Sync en back-up (Tarapp-afspraken) ----------------
function planSync() { if (!syncCfg.u || !syncCfg.r) return; clearTimeout(syncTimer); syncTimer = setTimeout(syncNu, BUNDEL_MS) }
async function syncNu() {
  clearTimeout(syncTimer)
  if (!syncCfg.u || !syncCfg.r) { syncStatus = ''; return }
  const r = await ronde(syncCfg, S.tochten, (u, o) => fetch(u, o), syncServer)
  syncStatus = r.status
  syncServer = r.server ?? syncServer
  if (r.rev !== syncCfg.rev) { syncCfg = { ...syncCfg, rev: r.rev }; bewaarSync(syncCfg) }
  if (r.veranderd) {
    S.tochten = r.tochten
    bewaar(S)
    if (huidig?.id && S.tochten[huidig.id] && !S.tochten[huidig.id].weg) { huidig = vanOpslag(S.tochten[huidig.id]); herbereken() }
    renderLinks()
  }
  syncTimer = setTimeout(syncNu, PEIL_MS)
}
function koppelUitLink() {
  const k = leesKoppel(location.hash)
  if (!k) return
  history.replaceState(null, '', location.pathname + location.search)
  if (syncCfg.r === k.r) return
  if (confirm('Deze link koppelt je aan een gedeelde groep tochten. Jullie tochten worden samengevoegd; er gaat niets verloren. Koppelen?')) {
    syncCfg = { u: k.u, r: k.r, rev: '' }
    bewaarSync(syncCfg)
    syncServer = null
    syncNu()
    toast('Gekoppeld. Tochten worden samengevoegd.')
  }
}
function meer() {
  open('Meer', Sch.meerHtml({ meta: { ...D.index.tellingen ? { gebouwd: D.index.gebouwd, tellingen: D.index.tellingen, tegels: D.index.tegels, bronnen: D.index.bronnen } : {} }, sync: syncCfg, syncStatus, tochtenAantal: Object.values(S.tochten).filter((t) => !t.weg).length, versie: APP_VERSION }) + '<input type="file" id="import-bestand" accept="application/json" hidden>')
}

// ---------------- Acties (klikken) ----------------
const acties = {
  voorstel: (el) => kiesVoorstel(+el.dataset.i),
  'voorstel-toon': (el) => toonVoorstel(+el.dataset.i),
  'vergelijk-voorstellen': () => open('Voorstellen naast elkaar', Sch.vergelijkVoorstellenHtml(voorstellen.tochten)),
  'wijzig-criteria': () => { formOpen = true; gaNaarTab('plan'); $('#plan-form select, #plan-form input')?.focus() },
  'naar-voorstellen': () => { formOpen = false; toonDetail(null); gaNaarTab('plan') },
  'opnieuw-zoeken': () => { formOpen = true; renderLinks(); maakTochten() },
  'start-wis': () => { gekozenStart = null; kaart.markeer(null); renderLinks() },
  etappe: (el) => toonEtappe(+el.dataset.i),
  hut: (el) => toonHut(el.dataset.id),
  start: () => { const s = huidig?.plan.start; if (s) { kaart.vlieg(s.lon, s.lat, 14); kaart.markeer(s.lon, s.lat, s.naam) } },
  ferrata: (el) => { const fid = +el.dataset.fid; if (fid >= 0) toonFerrata(fid) },
  top: (el) => { kaart.vlieg(+el.dataset.lon, +el.dataset.lat, 14); kaart.markeer(+el.dataset.lon, +el.dataset.lat) },
  bewaar: () => { naarOpslag(); toast('Tocht opgeslagen.'); renderLinks() },
  boekingen: () => open('Boekingslijst en tijdlijn', Sch.boekingslijstHtml(boekRijen())),
  kosten: () => open('Kosten per persoon', Sch.kostenHtml(kosten(), S.apparaat.kosten)),
  gpx: () => gpxDialoog(),
  'gpx-dag': (el) => {
    const d = el.dataset.dag === 'all' ? null : +el.dataset.dag
    deelBestand(gpxBestandsnaam(huidig.naam, d), maakGpx({ naam: huidig.naam, dagen: berekend.gpx }, d), 'application/gpx+xml')
  },
  gids: () => gids(),
  terugweg: () => zoekTerugweg(),
  'alt-gebruik': (el) => {
    const i = +el.dataset.i
    const alt = berekend.etappes[i]?.alt
    if (!alt?.lijn?.length) return
    const m = alt.lijn[Math.floor(alt.lijn.length / 2)]
    wijzigPlan((p) => { p.vias = { ...(p.vias || {}), [i]: [[+m[0].toFixed(5), +m[1].toFixed(5)]] } })
    if (alt.soort === 'ferrata') toast('Wandelvariant gekozen. Let op: de rest van de etappe kan nog over een andere ferrata lopen.')
  },
  'hut-in': (el) => {
    if (!huidig) { toast('Maak of open eerst een tocht.'); return }
    const id = detail.id
    const pos = Math.min(+(el.dataset.pos ?? huidig.plan.huts.length), huidig.plan.huts.length)
    const naam = D.hutMap.get(id)?.naam || 'Hut'
    wijzigPlan((p) => { if (!p.huts.includes(id)) { p.huts.splice(pos, 0, id); p.vias = verschuifVias(p.vias, pos, 'in') } }, `${naam} toegevoegd als nacht ${pos + 1}.`)
    toonHut(id)
  },
  'top-mee': (el) => {
    const dag = +el.dataset.dag
    const via = el.dataset.via.split(',').map(Number)
    const nieuw = viasMetTop(dag, via)
    wijzigPlan((p) => { p.vias = { ...(p.vias || {}), [dag]: nieuw } }, `${el.dataset.naam} meegenomen op dag ${dag + 1}.`)
  },
  'top-uit': (el) => {
    const dag = +el.dataset.dag
    const via = el.dataset.via.split(',').map(Number)
    wijzigPlan((p) => { p.vias = { ...(p.vias || {}), [dag]: (p.vias?.[dag] || []).filter((v) => !zelfdeVia(v, via)) } }, `Top weggelaten op dag ${dag + 1}.`)
  },
  'hut-vervang': (el) => {
    const id = detail.id
    const i = +el.dataset.i
    const oud = D.hutMap.get(huidig.plan.huts[i])?.naam || 'de hut'
    wijzigPlan((p) => { p.huts[i] = id; p.vias = verschuifVias(p.vias, i, 'vervang') }, `Nacht ${i + 1}: ${oud} vervangen door ${D.hutMap.get(id)?.naam || 'de nieuwe hut'}.`)
    toonHut(id)
  },
  'hut-uit': () => {
    const id = detail.id
    const pos = huidig.plan.huts.indexOf(id)
    wijzigPlan((p) => { p.huts = p.huts.filter((h) => h !== id); p.vias = verschuifVias(p.vias, pos, 'uit') }, `${D.hutMap.get(id)?.naam || 'Hut'} uit de tocht gehaald.`)
    toonDetail(null)
  },
  open: (el) => { huidig = vanOpslag(S.tochten[el.dataset.id]); S.apparaat.actieveTocht = huidig.id; opslaan(); terug = null; actief = null; berekend = null; toonDetail(null); gaNaarTab('tocht'); herbereken({ zoom: true }) },
  wis: (el) => { if (!confirm('Deze tocht verwijderen?')) return; const id = el.dataset.id; S.tochten[id] = { id, gemaakt: S.tochten[id].gemaakt, door: S.tochten[id].door, weg: nu() }; vergelijkSet.delete(id); if (huidig?.id === id) { huidig = null; berekend = null; kaart.tekenTocht(null) } opslaan(); renderLinks() },
  vergelijk: () => vergelijk(),
  'sync-start': () => {
    const u = $('#sync-url').value.trim().replace(/\/+$/, '')
    if (!/^https:\/\//.test(u)) { toast('Vul het https-adres van je worker in.'); return }
    syncCfg = { u, r: nieuweCode(), rev: '' }
    bewaarSync(syncCfg)
    syncNu()
    meer()
  },
  'sync-deel': async () => { const l = maakKoppel(location.origin + location.pathname, syncCfg); try { await navigator.clipboard.writeText(l); toast('Koppel-link gekopieerd.') } catch { prompt('Koppel-link:', l) } },
  'sync-los': () => { if (confirm('Ontkoppelen? Je tochten blijven op dit toestel.')) { syncCfg = { u: '', r: '', rev: '' }; bewaarSync(syncCfg); meer() } },
  export: () => deelBestand(`huttenkaart-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'huttenkaart', v: 1, gemaakt: new Date().toISOString(), tochten: S.tochten }, null, 1), 'application/json'),
  import: () => $('#import-bestand').click(),
  'nu-bijwerken': () => nuBijwerken(),
}

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-actie]')
  if (el && acties[el.dataset.actie] && el.dataset.actie !== 'kies-vergelijk') { ev.preventDefault(); acties[el.dataset.actie](el); return }
  const t = ev.target.closest('[data-tab]')
  if (t) gaNaarTab(t.dataset.tab)
})
// Muis boven een voorstel of dag: die op de kaart benadrukken (alleen bij een muis; aanraken klikt gewoon)
$('#links').addEventListener('pointerover', (ev) => {
  if (ev.pointerType !== 'mouse') return
  const el = ev.target.closest('[data-licht]')
  const k = el?.dataset.licht || null
  const v = k?.[0] === 'v' ? +k.slice(1) : null
  const d = k?.[0] === 'd' ? +k.slice(1) : null
  if (v === voorstelLicht && d === dagLicht) return
  voorstelLicht = v
  dagLicht = d
  syncKaart()
})
$('#links').addEventListener('pointerleave', () => { if (voorstelLicht != null || dagLicht != null) { voorstelLicht = null; dagLicht = null; syncKaart() } })
document.addEventListener('submit', (ev) => { if (ev.target.id === 'plan-form') { ev.preventDefault(); maakTochten() } })
document.addEventListener('change', async (ev) => {
  const el = ev.target
  if (el.closest('#plan-form') && el.name === 'land') {
    bewaarFormulier()
    landFilter = el.value
    const zicht = regios.filter((r) => !landFilter || r.land === landFilter)
    if (landFilter && !zicht.some((r) => r.id === S.apparaat.opties.regio)) S.apparaat.opties = { ...S.apparaat.opties, regio: zicht[0].id }
    if (zicht.length) kaart.passend(zicht.map((r) => bboxRond(r.lon, r.lat, r.km)).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]))
    renderLinks()
    return
  }
  if (el.closest('#plan-form') && el.name === 'regioKleur') {
    bewaarFormulier()
    regioKleur = el.value
    if (regioKleur === 'toppen') laadToppen(regios.filter((r) => !landFilter || r.land === landFilter).map((r) => r.id))
    renderLinks()
    return
  }
  if (el.closest('#plan-form') && el.name === 'regio') { if (el.value !== '_start') kiesRegio(el.value); return }
  if (el.closest('#plan-form') && el.name === 'modus') { $('#plan-form [name=maxFerrata]').disabled = el.value === 'wandel'; $('#plan-form [name=ferrataKeuze]').disabled = el.value !== 'combi' }
  else if (el.dataset.laag) { S.apparaat.lagen[el.dataset.laag] = el.checked; opslaan(); kaart.zetLagen(S.apparaat.lagen, netwerkProfiel(S.apparaat.profiel)); syncKaart() }
  else if (el.dataset.basis !== undefined && el.tagName === 'SELECT') { S.apparaat.basis = el.value; opslaan(); kaart.zetBasis(el.value) }
  else if (el.dataset.actie === 'kies-vergelijk') { if (el.checked) { if (vergelijkSet.size >= 3) { el.checked = false; toast('Maximaal 3 tochten.'); return } vergelijkSet.add(el.dataset.id) } else vergelijkSet.delete(el.dataset.id); renderLinks() }
  else if (el.closest('#kosten-form')) { const f = new FormData($('#kosten-form')); S.apparaat.kosten = { lid: !!f.get('lid'), personen: Math.max(1, +f.get('personen') || 2) }; opslaan(); open('Kosten per persoon', Sch.kostenHtml(kosten(), S.apparaat.kosten)) }
  else if (el.id === 'eigen-graad') {
    const k = el.dataset.sleutel
    if (!k) return
    if (el.value === '') delete S.apparaat.graden[k]
    else S.apparaat.graden[k] = Number(el.value)
    opslaan()
    toast(el.value === '' ? 'Weer de graad uit OpenStreetMap.' : 'Eigen graad opgeslagen; telt mee in routes en voorstellen.')
    if (detail?.soort === 'ferrata') toonFerrata(detail.fid)
    if (huidig) herbereken()
  }
  else if (el.id === 'tocht-naam' && huidig) { huidig.naam = el.value.slice(0, 80) || 'Tocht'; if (huidig.opgeslagen) { S.tochten[huidig.id].v.naam = register(huidig.naam); opslaan() } }
  else if (el.id === 'import-bestand' && el.files[0]) {
    try {
      const j = JSON.parse(await el.files[0].text())
      if (j.app !== 'huttenkaart') throw new Error('geen Huttenkaart-back-up')
      const { staat, nieuw } = importeer(S, { tochten: j.tochten })
      Object.assign(S, staat)
      opslaan()
      toast(`Back-up ingelezen: ${nieuw} nieuwe tocht(en).`)
      renderLinks()
    } catch (e) { toast(`Inlezen mislukt: ${e.message}`) }
  }
})
const sluitDetail = () => { toonDetail(null); actief = null; renderLinks() }
$('#rechts-dicht').addEventListener('click', sluitDetail)
$('#rechts-vorige').addEventListener('click', () => stap(-1))
$('#rechts-volgende').addEventListener('click', () => stap(1))
$('#dialoog-dicht').addEventListener('click', sluitDialoog)
$('#dialoog').addEventListener('click', (ev) => { if (ev.target.id === 'dialoog') sluitDialoog() })
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') { if (!$('#dialoog').hidden) sluitDialoog(); else if (!$('#lagen').hidden) $('#lagen-knop').click(); else if (detail) sluitDetail(); return }
  // Sneltoetsen alleen als je niet aan het typen bent en er geen venster open is
  const doel = ev.target
  if (ev.altKey || ev.ctrlKey || ev.metaKey || !$('#dialoog').hidden) return
  if (doel.closest?.('input, select, textarea, [contenteditable], .leaflet-container')) return
  if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') { ev.preventDefault(); stap(ev.key === 'ArrowRight' ? 1 : -1) }
  else if (/^[1-9]$/.test(ev.key) && berekend && +ev.key <= berekend.etappes.length && (tab === 'tocht' || detail?.soort === 'etappe')) toonEtappe(+ev.key - 1)
})
$('#meer-knop').addEventListener('click', () => meer())
$('#lagen-knop').addEventListener('click', () => {
  const p = $('#lagen')
  p.hidden = !p.hidden
  $('#lagen-knop').setAttribute('aria-expanded', String(!p.hidden))
  if (!p.hidden) p.innerHTML = Sch.lagenHtml(S.apparaat.lagen, S.apparaat.basis)
})

// ---------------- Start ----------------
async function start() {
  status('Laden…')
  try {
    regios = await haalJson('data/regios.json')
    boekLijst = await haalJson('data/boeking.json').catch(() => boekLijst)
    D = await new AlpenData((p) => haalJson(`data/alpen/${p}`)).start()
  } catch (e) {
    console.error(e)
    status('')
    toast('De Alpen-data kon niet laden. Ben je offline en is de app nog nooit geopend?', 8000)
    return
  }
  kaart = maakKaart($('#kaart'), {
    tegel: (n) => D.tegel(n),
    punten: (n) => D.punten(n),
    netwerk: (prof, n) => haalJson(`data/alpen/nk/${prof}/${n}.json`).catch(() => ({ verbindingen: [] })),
    onHut: (id) => toonHut(id),
    onFerrata: (fid) => toonFerrata(fid),
    onEtappe: (i) => toonEtappe(i),
    onVoorstel: (i) => toonVoorstel(i, { zoom: false }),
    onRegio: (id) => kiesRegio(id),
    onLift: (id) => { const l = D.liftMap.get(id); if (l) toonDetail({ soort: 'lift', titel: l.naam || 'Lift', html: `<dl class="feiten"><dt>Soort</dt><dd>${Sch.esc(l.soort)}</dd><dt>Dal → berg</dt><dd>${l.hoogteDal ?? '?'} → ${l.hoogteBerg ?? '?'} m</dd><dt>Ritduur</dt><dd>${l.duurMin} min ${l.bron?.duurMin === 'osm' ? '' : '(schatting uit de lengte)'}</dd><dt>Zomerbedrijf</dt><dd>onbekend: kijk op de website van de lift</dd></dl>${l.web ? `<a class="knop knop--klein" href="${Sch.esc(l.web)}" target="_blank" rel="noopener">Website (tijden en prijzen)</a>` : `<a class="knop knop--klein knop--rand" target="_blank" rel="noopener" href="https://duckduckgo.com/?q=${encodeURIComponent(`${l.naam || ''} seilbahn sommer`)}">Zoek tijden en prijzen</a>`}<p class="bron">OpenStreetMap</p>` }) },
    onEten: (e) => toonDetail({ soort: 'eten', titel: e.naam, html: `<p class="klein">${Sch.esc(e.reden || 'Eetgelegenheid')}</p><dl class="feiten"><dt>Hoogte</dt><dd>${e.hoogte ?? '?'} m</dd><dt>Open</dt><dd>${Sch.esc(e.opening || 'onbekend')}</dd></dl>${e.contact?.web ? `<a href="${Sch.esc(e.contact.web)}" target="_blank" rel="noopener">Website</a>` : ''}<p class="bron">OpenStreetMap</p>` }),
    onTop: (t) => toonDetail({ soort: 'top', titel: `▲ ${t.naam}`, html: `<p>${t.hoogte ? `${t.hoogte} m` : ''}</p><p class="klein">Toppen als doel per etappe of vanuit een hut staan bij de tocht.</p><p class="bron">OpenStreetMap</p>` }),
    onToegang: (t) => toonDetail({ soort: 'toegang', titel: t.naam || (t.bij ? `Parkeerplaats bij ${t.bij}` : 'Toegangspunt'), html: `<p class="klein">${t.soort === 'ov' ? 'Ov-halte' : t.soort === 'lift' ? 'Dalstation lift' : 'Parkeerplaats'}${t.capaciteit ? ` · ${t.capaciteit} plekken` : ''}${t.kosten ? ` · ${t.kosten}` : ''}</p><button class="knop knop--klein" data-actie="toegang-start" data-id="${Sch.esc(t.id)}">Start hier een tocht</button>`, t }),
    onKaartKlik: (lon, lat) => {
      if (tab !== 'plan' || bezig) return
      gekozenStart = { type: 'punt', naam: `punt ${lat.toFixed(3)}, ${lon.toFixed(3)}`, lon, lat }
      formOpen = true
      kaart.markeer(lon, lat, 'Startpunt')
      renderLinks()
    },
  })
  acties['toegang-start'] = () => { const t = detail.t; gekozenStart = { type: 'toegang', id: t.id, naam: t.naam || (t.bij ? `Parkeerplaats bij ${t.bij}` : 'Startpunt'), soort: t.soort, lon: t.lon, lat: t.lat, g: t.g }; formOpen = true; gaNaarTab('plan'); kaart.markeer(t.lon, t.lat, 'Startpunt') }
  for (const r of regios) regioStat.set(r.id, regioCijfers(r, { hutten: D.hutten, ferratas: D.ferratas }))
  if (D.index.grens?.length) for (const v of regioVlakken(regios, D.index.grens)) vlakken.set(v.id, v)
  kaart.zetBasis(S.apparaat.basis)
  kaart.zetLagen(S.apparaat.lagen, netwerkProfiel(S.apparaat.profiel))
  kaart.zetData(D)
  const regio = regios.find((r) => r.id === S.apparaat.opties.regio) || regios[0]
  kaart.vlieg(regio.lon, regio.lat, S.apparaat.actieveTocht ? 10 : 8) // zonder tocht: overzicht met de gebieden eromheen
  rek.start().catch((e) => console.warn('worker', e))
  registreer()
  try { S.apparaat.persistent = (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false } catch { /* geen ondersteuning */ }
  if (eersteStart) S.apparaat.seenVersion = String(APP_VERSION)
  opslaan()
  koppelUitLink()
  if (syncCfg.u) syncNu()
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && syncCfg.u) syncNu() })
  const actieve = S.apparaat.actieveTocht && S.tochten[S.apparaat.actieveTocht]
  if (actieve && !actieve.weg) { huidig = vanOpslag(actieve); herbereken() }
  renderLinks()
  status('')
  if (Number(S.apparaat.seenVersion || 0) < APP_VERSION) {
    open('Wat is er nieuw?', Sch.nieuwHtml(CHANGELOG.filter((c) => c.v > Number(S.apparaat.seenVersion || 0))))
    S.apparaat.seenVersion = String(APP_VERSION)
    opslaan()
  }
  window.__huttenkaart = { S, rek, acties, gaNaarTab, get huidig() { return huidig }, get berekend() { return berekend }, get voorstellen() { return voorstellen }, get voorstelActief() { return voorstelActief }, get detail() { return detail }, get D() { return D }, kaart, toonHut, toonEtappe, toonFerrata, tijdTekst }
  document.body.dataset.klaar = '1'
}

start()
