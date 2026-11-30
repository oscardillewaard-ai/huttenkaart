// Huttenkaart: de hoofd-controller. Rekenen zit in graaf.js/etappe.js/ontdek.js/generator.js,
// tekenen in kaart.js en schermen.js; dit bestand verbindt ze en beheert de staat.
import { Graaf } from './graaf.js'
import { berekenTocht, gpxDagen, etappeProfiel } from './tochtmodel.js'
import { padLijn } from './etappe.js'
import { maakGpx, gpxBestandsnaam } from './gpx.js'
import { maakKaart } from './kaart.js'
import { maakRekenaar } from './rekenaar.js'
import { laad, bewaar, laadSync, bewaarSync } from './store.js'
import { schoonProfiel, schoonPlan } from './validate.js'
import { importeer } from './merge.js'
import { ronde, nieuweCode, maakKoppel, leesKoppel, PEIL_MS, BUNDEL_MS } from './sync.js'
import { registreer, nuBijwerken } from './updates.js'
import { APP_VERSION } from './versie.js'
import { tijdTekst } from './tijd.js'
import { ferrataLabel as ferrataLabelKort } from './graad.js'
import { ferrataGroepen, ferrataSleutel, zetGraden, osmGraad } from './ontdek.js'
import { profielSvg, punt as profielPunt } from './profielgrafiek.js'
import * as Sch from './schermen.js'

const $ = (s) => document.querySelector(s)
const nu = () => Date.now()
const nieuwId = () => 't' + nu().toString(36) + Math.random().toString(36).slice(2, 6)

// ---------------- Staat ----------------
const { staat: S, nieuw: eersteStart } = laad()
let syncCfg = laadSync()
const rek = maakRekenaar()
let kaart = null
let regios = []
let pack = null // het geladen gebied
let tab = 'kaart'
let paneelHoog = false
let paneel = null // {modus, arg}
let huidig = null // de tocht die open staat
let berekend = null
let actieveEtappe = null
let altAan = false
let kiesModus = null // 'gen-start' | 'start' | 'eind'
let ontdek = { startPunt: null, zoek: '', zoekLijst: [], bezig: false, resultaat: null, fout: null }
let netwerkBezig = false
let netwerkTimer = null
let dagtochtenCache = new Map()
let syncStatus = ''
let syncServer = null
let syncTimer = null

// ---------------- Kleine hulpjes ----------------
function toast(tekst, actie) {
  const el = $('#toast')
  el.innerHTML = `${Sch.esc(tekst)}${actie ? `<button data-toast="${actie.id}">${Sch.esc(actie.tekst)}</button>` : ''}`
  el.hidden = false
  toast.actie = actie
  clearTimeout(toast.t)
  toast.t = setTimeout(() => (el.hidden = true), actie ? 6000 : 3200)
}
const status = (t) => {
  const el = $('#status')
  el.hidden = !t
  if (t) el.textContent = t
}

function opslaan() {
  bewaar(S, () => toast('Opslaan lukt niet. Maak een back-up onder Meer.'))
  planSync()
}

// ---------------- Tochten ----------------
const register = (w) => ({ w, t: nu() })

function tochtNaarHuidig(t) {
  return { id: t.id, naam: t.v.naam.w, gebied: t.v.gebied.w, plan: t.v.plan.w, profiel: t.v.profiel.w, boek: t.v.boek.w, notitie: t.v.notitie.w }
}

function maakTocht({ naam, plan, profiel }) {
  const id = nieuwId()
  S.tochten[id] = { id, gemaakt: nu(), door: S.apparaat.ik, v: { naam: register(naam), gebied: register(pack.meta.id), plan: register(plan), profiel: register(profiel), notitie: register(''), boek: register({}) } }
  S.apparaat.actieveTocht = id
  opslaan()
  return id
}

function zetVeld(veld, w) {
  if (!huidig) return
  huidig[veld] = w
  if (huidig.id && S.tochten[huidig.id] && !S.tochten[huidig.id].weg) {
    S.tochten[huidig.id].v[veld] = register(w)
    opslaan()
  }
}

function leegPlan() {
  return { start: null, huts: [], eind: null, vias: {} }
}

function nieuweConcept(plan = leegPlan(), naam = 'Nieuwe tocht') {
  huidig = { id: null, naam, gebied: pack.meta.id, plan, profiel: { ...S.apparaat.profiel }, boek: {}, notitie: '' }
  actieveEtappe = null
  altAan = false
  herbereken()
}

function zorgVoorTocht() {
  if (!huidig) nieuweConcept()
  if (!huidig.id) {
    huidig.id = maakTocht({ naam: huidig.naam, plan: huidig.plan, profiel: huidig.profiel })
    zetVeld('boek', huidig.boek)
    zetVeld('notitie', huidig.notitie)
  }
}

function wijzigPlan(fn) {
  zorgVoorTocht()
  const p = JSON.parse(JSON.stringify(huidig.plan))
  fn(p)
  huidig.plan = schoonPlan(p)
  zetVeld('plan', huidig.plan)
  herbereken()
}

function herbereken() {
  if (!pack || !huidig) {
    berekend = null
    kaart?.wisTocht()
    badge()
    return
  }
  berekend = berekenTocht(pack.g, pack.data, huidig.plan, huidig.profiel)
  if (actieveEtappe != null && actieveEtappe >= berekend.etappes.length) actieveEtappe = null
  tekenTocht()
  kaart.markeerHutten(new Set(huidig.plan.huts))
  badge()
  if (paneel?.modus === 'tocht') renderPaneel({ behoudScroll: true })
}

function tekenTocht() {
  let alt = null
  const e = actieveEtappe != null ? berekend.etappes[actieveEtappe] : null
  if (altAan && e?.alt) alt = padLijn(pack.g, e.alt.codes)
  kaart.toonTocht(berekend.etappes, { actief: actieveEtappe, alt })
}

function badge() {
  const n = huidig?.plan.huts.length || 0
  const el = $('#tocht-teller')
  el.hidden = !n
  el.textContent = n
}

function tochtLijst() {
  return Object.values(S.tochten)
    .filter((t) => !t.weg)
    .sort((a, b) => b.gemaakt - a.gemaakt)
    .map((t) => ({ id: t.id, naam: t.v.naam.w, dagen: Math.max(1, (t.v.plan.w.huts?.length || 0) + (t.v.plan.w.start ? 0 : -1) + (t.v.plan.w.eind ? 1 : 0)) }))
}

function openTocht(id) {
  const t = S.tochten[id]
  if (!t || t.weg) return
  if (t.v.gebied.w && t.v.gebied.w !== pack.meta.id) {
    toast('Deze tocht hoort bij een ander gebied; ik schakel over…')
    laadGebied(t.v.gebied.w).then(() => openTocht(id))
    return
  }
  huidig = tochtNaarHuidig(t)
  S.apparaat.actieveTocht = id
  actieveEtappe = null
  altAan = false
  opslaan()
  herbereken()
  gaNaarTab('tocht')
  zoomOpTocht()
}

const paneelRuimte = () => ($('#paneel').hidden ? 20 : $('#paneel').offsetHeight + 20)

function zoomOpTocht() {
  if (!berekend) return
  const pts = berekend.etappes.flatMap((e) => e.segmenten?.flatMap((s) => s.lijn) || [])
  if (pts.length) kaart.pas(pts, { paddingBottomRight: [20, paneelRuimte()], paddingTopLeft: [20, 70] })
}

// ---------------- Panelen ----------------
function open(modus, arg, { hoog = false } = {}) {
  paneelHoog = hoog
  paneel = { modus, arg, hoog }
  renderPaneel({ focus: true })
}

function sluitPaneel() {
  paneel = null
  kiesModus = null
  $('#paneel').hidden = true
  if (tab !== 'kaart') {
    tab = 'kaart'
    navMarkeer()
  }
}

function titel(p) {
  return { hut: () => p.arg.naam, ferrata: () => p.arg.gr.naam, verbinding: () => 'Verbinding', ontdek: () => 'Ontdek een tocht', tocht: () => 'Mijn tocht', meer: () => 'Meer', lagen: () => 'Lagen en legenda', gebied: () => 'Kies een gebied', nieuw: () => 'Wat is er nieuw?', bereik: () => `Bereik vanaf ${p.arg.hut.naam.split(' - ')[0]}` }[p.modus]()
}

function renderPaneel({ focus = false, behoudScroll = false } = {}) {
  if (!paneel) return
  const el = $('#paneel')
  const inh = $('#paneel-inhoud')
  const scroll = inh.scrollTop
  const ctx = { meta: pack?.meta }
  let html = ''
  const m = paneel.modus
  if (m === 'hut') {
    const h = paneel.arg
    const inTocht = !!huidig?.plan.huts.includes(h.id)
    const dt = dagtochtenCache.get(h.id + JSON.stringify(S.apparaat.profiel))
    html = Sch.hutHtml(h, { ...ctx, inTocht, boek: inTocht ? huidig.boek?.[h.id] : undefined, dagtochten: dt, bezig: !dt && h.n != null })
  } else if (m === 'verbinding') {
    html = Sch.verbindingHtml(paneel.arg, pack.hutMap.get(paneel.arg.a), pack.hutMap.get(paneel.arg.b))
  } else if (m === 'ontdek') {
    html = Sch.ontdekHtml({ opties: S.apparaat.opties, profiel: S.apparaat.profiel, startNaam: ontdek.startPunt?.naam, zoek: ontdek.zoek, zoekLijst: ontdek.zoekLijst, bezig: ontdek.bezig, resultaat: ontdek.resultaat, fout: ontdek.fout })
  } else if (m === 'tocht') {
    html = Sch.tochtHtml({ huidig, berekend, actief: actieveEtappe, altAan, lijst: tochtLijst(), opgeslagen: !!huidig?.id, profiel: huidig?.profiel || S.apparaat.profiel, hutNaam: (id) => pack.hutMap.get(id)?.naam, kiesModus })
  } else if (m === 'meer') {
    html = Sch.meerHtml({ ik: S.apparaat.ik, sync: syncCfg, syncStatus, persistent: S.apparaat.persistent, meta: pack?.meta, tochtenAantal: tochtLijst().length })
  } else if (m === 'lagen') {
    html = Sch.lagenHtml({ lagen: S.apparaat.lagen, basis: S.apparaat.basis, netwerkUren: S.apparaat.netwerkUren, bezigNetwerk: netwerkBezig })
  } else if (m === 'gebied') {
    html = Sch.gebiedHtml(regios, pack?.meta.id)
  } else if (m === 'nieuw') {
    html = Sch.nieuwHtml(paneel.arg || 0)
  } else if (m === 'bereik') {
    html = bereikHtml(paneel.arg)
  } else if (m === 'ferrata') {
    const { gr, sleutel } = paneel.arg
    html = Sch.ferrataHtml({ naam: gr.naam, lengte: gr.lengte, op: gr.op, osm: osmGraad(pack.g, gr), eigen: S.apparaat.graden[sleutel] ?? null, onbekend: gr.onbekend })
  }
  $('#paneel-titel').textContent = titel(paneel)
  inh.innerHTML = html
  el.hidden = false
  el.classList.toggle('paneel--hoog', paneelHoog)
  const stand = $('#paneel-stand')
  stand.setAttribute('aria-expanded', String(paneelHoog))
  stand.setAttribute('aria-label', paneelHoog ? 'Paneel kleiner maken' : 'Paneel groter maken')
  inh.scrollTop = behoudScroll ? scroll : 0
  naRender()
  if (focus) $('#paneel-titel').focus({ preventScroll: true })
}

function bereikHtml({ uren, res }) {
  const chips = [2, 3, 4, 5, 6].map((u) => `<button data-actie="bereik-uren" data-waarde="${u}" aria-pressed="${u === uren}">${u} u</button>`).join('')
  const lijst = res ? res.huts.map((r) => { const h = pack.hutMap.get(r.id); return `<button class="kaartje" style="width:100%;text-align:left;cursor:pointer" data-actie="hut-open" data-id="${Sch.esc(r.id)}"><b>${Sch.esc(h.naam.split(' - ')[0])}</b> <span class="klein">${tijdTekst(r.uren)} · ↑ ${r.op} m${r.ferrata ? ' · ferrata' : ''}</span></button>` }).join('') : '<p class="klein">Rekenen…</p>'
  return `<div class="keuze" role="group" aria-label="Maximale looptijd" style="margin-bottom:10px">${chips}</div>${res ? `<p class="klein">${res.huts.length} hutten binnen ${uren} u. Groen op de kaart = bereikbare paden.</p>` : ''}${lijst}<div class="rij" style="margin-top:10px"><button class="knop knop--rand" data-actie="bereik-weg">Bereik wissen</button></div>`
}

function naRender() {
  // Hoogteprofiel van de actieve etappe
  if (paneel?.modus === 'tocht' && actieveEtappe != null && berekend?.etappes[actieveEtappe]?.codes) {
    const doel = $(`#profiel-${actieveEtappe}`)
    if (doel) {
      const e = berekend.etappes[actieveEtappe]
      const pts = etappeProfiel(pack.g, e)
      doel.innerHTML = profielSvg(pts, { b: Math.min(380, doel.clientWidth || 340), label: `Hoogteprofiel dag ${actieveEtappe + 1}` })
      const svg = doel.querySelector('svg')
      const tekst = $('#profiel-tekst')
      if (svg) {
        const cursor = svg.querySelector('.cursor')
        const toon = (ev) => {
          const r = svg.getBoundingClientRect()
          const vb = svg.viewBox.baseVal
          const x = ((ev.clientX - r.left) / r.width) * vb.width
          const f = Math.min(1, Math.max(0, (x - 40) / (vb.width - 48)))
          const p = profielPunt(pts, f)
          cursor.removeAttribute('hidden')
          cursor.setAttribute('x1', 40 + f * (vb.width - 48))
          cursor.setAttribute('x2', 40 + f * (vb.width - 48))
          tekst.textContent = `${(p.d / 1000).toFixed(1).replace('.', ',')} km · ${Math.round(p.h)} m · helling ${Math.round(p.helling)}%${p.f ? ' · ferrata' : ''}`
        }
        svg.addEventListener('pointermove', toon)
        svg.addEventListener('pointerdown', toon)
      }
    }
  }
}

function gaNaarTab(t) {
  tab = t
  navMarkeer()
  if (t === 'kaart') {
    paneel = null
    $('#paneel').hidden = true
    kiesModus = null
  } else if (t === 'ontdek') open('ontdek', null)
  else if (t === 'tocht') open('tocht', null)
  else if (t === 'meer') open('meer', null, { hoog: true })
}

function navMarkeer() {
  for (const b of document.querySelectorAll('#nav button')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page')
    else b.removeAttribute('aria-current')
  }
}

// ---------------- Gebied laden ----------------
async function haal(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  return res.json()
}

async function laadGebied(id) {
  status('Gebied laden…')
  try {
    const dir = `data/${id}`
    const [meta, graph, hutsJ, poiJ] = await Promise.all([haal(`${dir}/meta.json`), haal(`${dir}/graph.json`), haal(`${dir}/huts.json`), haal(`${dir}/poi.json`)])
    const g = new Graaf(graph)
    zetGraden(g, S.apparaat.graden)
    const hutten = new Map(hutsJ.huts.map((h) => [h.id, h]))
    const poiMap = new Map(poiJ.poi.map((p) => [p.id, p]))
    pack = { meta, g, huts: hutsJ.huts, hutMap: hutten, poi: poiJ.poi, poiMap, liften: poiJ.liften, data: { hutten, poi: poiMap } }
    S.apparaat.gebied = id
    opslaan()
    kaart.zetGebied(regios.find((r) => r.id === id), g, { huts: pack.huts, poi: pack.poi, liften: pack.liften })
    kaart.zetLagen(S.apparaat.lagen)
    $('#gebied-naam').textContent = meta.naam
    await rek.laad({ graph, huts: hutsJ.huts, poi: poiJ.poi, graden: S.apparaat.graden })
    huidig = null
    berekend = null
    badge()
    const actief = S.apparaat.actieveTocht && S.tochten[S.apparaat.actieveTocht]
    if (actief && !actief.weg && actief.v.gebied.w === id) {
      huidig = tochtNaarHuidig(actief)
      herbereken()
    }
    status(null)
    herberekenNetwerk(true)
  } catch (e) {
    console.error(e)
    status(null)
    toast(`Gebied laden mislukt (${e.message}). Ben je offline en is het nog nooit geladen?`)
  }
}

function herberekenNetwerk(meteen = false) {
  clearTimeout(netwerkTimer)
  netwerkTimer = setTimeout(async () => {
    if (!pack) return
    if (!S.apparaat.lagen.netwerk) { kaart.wisNetwerk(); return }
    netwerkBezig = true
    status('Huttennetwerk berekenen…')
    const gebied = pack.meta.id
    try {
      const res = await rek.netwerk({ profiel: S.apparaat.profiel, maxUren: S.apparaat.netwerkUren, onbemand: false })
      if (pack.meta.id === gebied) kaart.toonNetwerk(res, pack.hutMap)
    } catch (e) {
      console.error(e)
    }
    netwerkBezig = false
    status(null)
  }, meteen ? 0 : 400)
}

// ---------------- Kaart-acties ----------------
function startPuntVan(type, bron) {
  return { type, id: bron.id, naam: bron.naam, lon: bron.lon, lat: bron.lat }
}

function kiesPunt(punt) {
  const modus = kiesModus
  kiesModus = null
  if (modus === 'gen-start') {
    ontdek.startPunt = punt
    ontdek.zoek = punt.naam
    ontdek.zoekLijst = []
    open('ontdek', null)
    toast(`Start: ${punt.naam}`)
    return true
  }
  if (modus === 'start' || modus === 'eind') {
    wijzigPlan((p) => { p[modus] = punt })
    if (modus === 'start' && !huidig.naam.trim()) zetVeld('naam', punt.naam)
    gaNaarTab('tocht')
    return true
  }
  return false
}

function toonHut(h) {
  if (kiesModus) { kiesPunt(startPuntVan('hut', h)); return }
  open('hut', h)
  if (h.n != null) {
    const sleutel = h.id + JSON.stringify(S.apparaat.profiel)
    if (!dagtochtenCache.has(sleutel)) {
      rek.dagtochten({ hutId: h.id, profiel: S.apparaat.profiel, maxUren: 8 }).then((r) => {
        dagtochtenCache.set(sleutel, r)
        if (paneel?.modus === 'hut' && paneel.arg.id === h.id) renderPaneel({ behoudScroll: true })
      }).catch(() => dagtochtenCache.set(sleutel, []))
    }
  }
}

async function toonBereik(hut, uren) {
  paneel = { modus: 'bereik', arg: { hut, uren, res: null }, hoog: false }
  renderPaneel()
  const res = await rek.bereik({ hutId: hut.id, profiel: S.apparaat.profiel, maxUren: uren, onbemand: false })
  if (paneel?.modus !== 'bereik' || paneel.arg.hut.id !== hut.id) return
  paneel.arg.res = res
  kaart.toonBereik(res, pack.hutMap)
  renderPaneel()
}

const kaartCb = {
  onHut: toonHut,
  onPoi: (p) => {
    if (kiesModus) { kiesPunt(startPuntVan('poi', p)); return }
    toast(`${kaart.soortNaam(p.soort)}: ${p.naam}${p.hoogte ? ` · ${p.hoogte} m` : ''}`)
  },
  onPad: (e, t) => {
    const n = pack.g.naam(e)
    toast(`${n || 'Pad'} · ${t ? `T${t}` : 'T-graad onbekend'} · ${Math.round(pack.g.E.l[e])} m`)
  },
  onFerrata: (e) => {
    const gr = ferrataGroepen(pack.g).find((x) => x.bogen.includes(e))
    if (gr) open('ferrata', { gr, sleutel: ferrataSleutel(pack.g, gr) })
  },
  onVerbinding: (v) => open('verbinding', v),
  onEtappe: (i) => { actieveEtappe = i; tekenTocht(); if (paneel?.modus !== 'tocht') gaNaarTab('tocht'); else renderPaneel({ behoudScroll: false }) },
  onKaart: (ll) => {
    if (kiesModus) kiesPunt({ type: 'punt', id: null, naam: 'Punt op de kaart', lon: +ll[0].toFixed(5), lat: +ll[1].toFixed(5) })
    else if (paneel && tab === 'kaart') sluitPaneel()
  },
  onSleepVia: (i, ll) => {
    const oud = JSON.stringify(huidig.plan.vias[i] || [])
    wijzigPlan((p) => { p.vias[i] = [ll] })
    const e = berekend.etappes[i]
    if (e?.fout) {
      wijzigPlan((p) => { p.vias[i] = JSON.parse(oud) })
      toast('Daar loopt geen pad dat binnen je graad-limieten past. Etappe teruggezet.')
    } else toast(`Dag ${i + 1} loopt nu via dat pad: ${tijdTekst(e.stats.uren)}`)
  },
}

// ---------------- Generator ----------------
function zoekStart(tekst) {
  const t = tekst.trim().toLowerCase()
  if (t.length < 2) return []
  const bron = [
    ...pack.huts.filter((h) => h.n != null).map((h) => ({ type: 'hut', id: h.id, naam: h.naam.split(' - ')[0], soort: 'hut', lon: h.lon, lat: h.lat })),
    ...pack.poi.filter((p) => ['dorp', 'lift', 'ov', 'parkeer'].includes(p.soort) && p.n != null).map((p) => ({ type: 'poi', id: p.id, naam: p.naam, soort: kaart.soortNaam(p.soort).toLowerCase(), lon: p.lon, lat: p.lat })),
  ]
  return bron.filter((b) => b.naam.toLowerCase().includes(t)).sort((a, b) => Number(b.naam.toLowerCase().startsWith(t)) - Number(a.naam.toLowerCase().startsWith(t)) || a.naam.length - b.naam.length).slice(0, 8)
}

function knoopVan(punt) {
  if (punt.type === 'hut') return pack.hutMap.get(punt.id)?.n
  if (punt.type === 'poi') return pack.poiMap.get(punt.id)?.n
  return pack.g.dichtstbijzijndeKnoop(punt.lon, punt.lat, { straalM: 1500 })?.n
}

async function stelVoor() {
  if (!ontdek.startPunt) { ontdek.fout = 'Kies eerst een startpunt: zoek een naam of tik op de kaart.'; renderPaneel({ behoudScroll: true }); return }
  const n = knoopVan(ontdek.startPunt)
  if (n == null) { ontdek.fout = 'Dit startpunt ligt niet aan een pad. Kies een ander punt.'; renderPaneel({ behoudScroll: true }); return }
  ontdek.fout = null
  ontdek.bezig = true
  ontdek.resultaat = null
  renderPaneel({ behoudScroll: true })
  try {
    const start = { ...ontdek.startPunt, n }
    const res = await rek.genereer({ start, opts: { ...S.apparaat.opties, aantal: 4 }, profiel: S.apparaat.profiel })
    res.start = ontdek.startPunt
    ontdek.resultaat = res
  } catch (e) {
    ontdek.fout = `Zoeken mislukte: ${e.message}`
  }
  ontdek.bezig = false
  renderPaneel({ behoudScroll: true })
  $('#paneel-inhoud').querySelector('article')?.scrollIntoView({ block: 'start' })
}

function openVoorstel(i) {
  const t = ontdek.resultaat.tochten[i]
  const lus = S.apparaat.opties.vorm === 'lus'
  const start = ontdek.startPunt
  const eind = lus ? start : { type: 'punt', id: null, naam: 'Eindpunt', lon: +t.eind.lon.toFixed(5), lat: +t.eind.lat.toFixed(5) }
  // Een ferrata-etappe krijgt een via-punt op de ferrata, zodat de route er ook na herberekenen overheen loopt.
  const vias = {}
  t.etappes.forEach((e, i) => { if (e.via) vias[i] = [e.via] })
  const plan = schoonPlan({ start, huts: t.huts, eind, vias })
  const dagen = t.etappes.length
  nieuweConcept(plan, `${start.naam.split(' - ')[0]}: ${dagen} dagen`)
  huidig.profiel = { ...S.apparaat.profiel }
  herbereken()
  gaNaarTab('tocht')
  zoomOpTocht()
}

// ---------------- Delen, GPX en back-up ----------------
async function deelBestand(naam, tekst, mime) {
  const bestand = new File([tekst], naam, { type: mime })
  try {
    if (navigator.canShare?.({ files: [bestand] })) {
      await navigator.share({ files: [bestand], title: naam })
      return
    }
  } catch (e) {
    if (e?.name === 'AbortError') return
  }
  const url = URL.createObjectURL(bestand)
  const a = document.createElement('a')
  a.href = url
  a.download = naam
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

function gpx(dag) {
  if (!berekend) return
  const dagen = gpxDagen(pack.g, berekend)
  const d = dag === 'all' ? null : Number(dag)
  deelBestand(gpxBestandsnaam(huidig.naam, d), maakGpx({ naam: huidig.naam, dagen }, d), 'application/gpx+xml')
}

function exportBackup() {
  const data = { app: 'huttenkaart', v: 1, gemaakt: new Date().toISOString(), tochten: S.tochten }
  deelBestand(`huttenkaart-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 1), 'application/json')
}

async function importBackup(bestand) {
  try {
    const j = JSON.parse(await bestand.text())
    if (j.app !== 'huttenkaart' || typeof j.tochten !== 'object') throw new Error('geen Huttenkaart-back-up')
    const { staat, nieuw } = importeer(S, { tochten: j.tochten })
    Object.assign(S, staat)
    opslaan()
    toast(`Back-up ingelezen: ${nieuw} nieuwe tocht${nieuw === 1 ? '' : 'en'}.`)
    renderPaneel()
  } catch (e) {
    toast(`Inlezen mislukt: ${e.message}`)
  }
}

// ---------------- Sync ----------------
function planSync() {
  if (!syncCfg.u || !syncCfg.r) return
  clearTimeout(syncTimer)
  syncTimer = setTimeout(syncNu, BUNDEL_MS)
}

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
    if (huidig?.id) {
      const t = S.tochten[huidig.id]
      if (t && !t.weg) { huidig = tochtNaarHuidig(t); herbereken() } else if (t?.weg) { huidig = null; berekend = null; kaart.wisTocht(); badge() }
    }
    if (paneel?.modus === 'tocht') renderPaneel({ behoudScroll: true })
  }
  if (paneel?.modus === 'meer') renderPaneel({ behoudScroll: true })
  clearTimeout(syncTimer)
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

// ---------------- Gebeurtenissen ----------------
const bijwerkLabel = {
  'opt-uren': (v) => tijdTekst(Number(v)),
  'netwerk-uren': (v) => tijdTekst(Number(v)),
  'opt-tempo': (v) => (Number(v) === 1 ? 'normaal' : Number(v) > 1 ? `${Math.round((v - 1) * 100)}% sneller` : `${Math.round((1 - v) * 100)}% langzamer`),
}

async function zetEigenGraad(rang) {
  const { gr, sleutel } = paneel.arg
  if (rang == null) delete S.apparaat.graden[sleutel]
  else S.apparaat.graden[sleutel] = rang
  opslaan()
  zetGraden(pack.g, S.apparaat.graden)
  kaart.hertekenFerrata()
  dagtochtenCache.clear()
  await rek.graden(S.apparaat.graden)
  if (huidig) herbereken()
  herberekenNetwerk(true)
  paneel.arg.gr = ferrataGroepen(pack.g).find((x) => ferrataSleutel(pack.g, x) === sleutel) || gr
  renderPaneel({ behoudScroll: true })
  toast(rang == null ? 'Graad teruggezet naar OSM' : `Graad ${ferrataLabelKort(rang)} ingesteld`)
}

function zetProfiel(wijziging) {
  // In het tocht-paneel gelden de instellingen voor de tocht, anders voor het apparaat (netwerk, generator).
  if (paneel?.modus === 'tocht' && huidig) {
    const p = schoonProfiel({ ...huidig.profiel, ...wijziging })
    if (wijziging.modus === 'wandel') p.maxFerrata = null
    else if (wijziging.modus && p.maxFerrata == null) p.maxFerrata = 3
    huidig.profiel = p
    zetVeld('profiel', p)
    herbereken()
    return
  }
  const p = schoonProfiel({ ...S.apparaat.profiel, ...wijziging })
  if (wijziging.modus === 'wandel') p.maxFerrata = null
  else if (wijziging.modus && p.maxFerrata == null) p.maxFerrata = 3
  S.apparaat.profiel = p
  opslaan()
  dagtochtenCache.clear()
  herberekenNetwerk()
  renderPaneel({ behoudScroll: true })
}

const acties = {
  tab: (d) => gaNaarTab(d.tab),
  'hut-open': (d) => { const h = pack.hutMap.get(d.id); kaart.vlieg(h.lon, h.lat, 14); toonHut(h) },
  'hut-toevoegen': (d) => {
    const h = pack.hutMap.get(d.id)
    wijzigPlan((p) => p.huts.push(h.id))
    paneel = null
    $('#paneel').hidden = true
    tab = 'kaart'
    navMarkeer()
    toast(`${h.naam.split(' - ')[0]} toegevoegd (${huidig.plan.huts.length} hut${huidig.plan.huts.length === 1 ? '' : 'ten'})`, { id: 'tocht', tekst: 'Bekijk tocht' })
  },
  'hut-bereik': (d) => toonBereik(pack.hutMap.get(d.id), 4),
  'bereik-uren': (d) => toonBereik(paneel.arg.hut, Number(d.waarde)),
  'bereik-weg': () => { kaart.wisBereik(); sluitPaneel() },
  'toon-ingang': (d) => { kaart.vlieg(Number(d.lon), Number(d.lat), 15); toast('Ingang van de ferrata'); sluitPaneel() },
  'boek-status': (d) => {
    const boek = { ...huidig.boek, [d.id]: { status: d.waarde || 'idee', notitie: huidig.boek?.[d.id]?.notitie || '' } }
    if (!d.waarde) delete boek[d.id]
    zetVeld('boek', boek)
    renderPaneel({ behoudScroll: true })
  },
  'verbinding-tocht': (d) => {
    nieuweConcept(schoonPlan({ start: null, huts: [d.a, d.b], eind: null, vias: {} }), `${pack.hutMap.get(d.a).naam.split(' - ')[0]} – ${pack.hutMap.get(d.b).naam.split(' - ')[0]}`)
    zorgVoorTocht()
    actieveEtappe = 0
    herbereken()
    gaNaarTab('tocht')
    zoomOpTocht()
  },
  'verbinding-toon': (d) => {
    const v = { huts: [d.a, d.b] }
    const tmp = berekenTocht(pack.g, pack.data, { start: null, huts: v.huts, eind: null, vias: {} }, S.apparaat.profiel, { alternatieven: false })
    kaart.toonTocht(tmp.etappes, { actief: null })
    kaart.pas(tmp.etappes.flatMap((e) => e.segmenten?.flatMap((s) => s.lijn) || []), { paddingBottomRight: [20, paneelRuimte()], paddingTopLeft: [20, 70] })
    sluitPaneel()
  },
  'start-kies': (d) => {
    const bron = d.type === 'hut' ? pack.hutMap.get(d.id) : pack.poiMap.get(d.id)
    ontdek.startPunt = startPuntVan(d.type, bron)
    ontdek.zoek = ontdek.startPunt.naam
    ontdek.zoekLijst = []
    renderPaneel({ behoudScroll: true })
    kaart.vlieg(bron.lon, bron.lat, 12)
  },
  'start-kaart': () => { kiesModus = 'gen-start'; $('#paneel').hidden = true; toast('Tik op een hut, dorp of plek op de kaart.') },
  'profiel-modus': (d) => zetProfiel({ modus: d.waarde }),
  'opt-vorm': (d) => { S.apparaat.opties.vorm = d.waarde; opslaan(); renderPaneel({ behoudScroll: true }) },
  'opt-dagen': (d) => { S.apparaat.opties.dagen = Math.min(8, Math.max(2, S.apparaat.opties.dagen + Number(d.waarde))); opslaan(); renderPaneel({ behoudScroll: true }) },
  'voorstel-open': (d) => openVoorstel(Number(d.i)),
  'tocht-nieuw': () => { nieuweConcept(); renderPaneel() },
  'tocht-open': (d) => openTocht(d.id),
  'tocht-weg': (d) => {
    const t = S.tochten[d.id]
    if (!t || !confirm(`Tocht "${t.v.naam.w}" verwijderen?`)) return
    S.tochten[d.id] = { id: t.id, gemaakt: t.gemaakt, door: t.door, weg: nu() }
    if (huidig?.id === d.id) { huidig = null; berekend = null; kaart.wisTocht(); kaart.markeerHutten(new Set()); badge() }
    opslaan()
    renderPaneel({ behoudScroll: true })
  },
  'tocht-bewaar': () => { zorgVoorTocht(); toast('Tocht bewaard'); renderPaneel({ behoudScroll: true }) },
  'start-zet': () => { kiesModus = kiesModus === 'start' ? null : 'start'; renderPaneel({ behoudScroll: true }); if (kiesModus) toast('Tik op de kaart op het startpunt'); if (kiesModus) { $('#paneel').hidden = true } },
  'eind-zet': () => { kiesModus = kiesModus === 'eind' ? null : 'eind'; renderPaneel({ behoudScroll: true }); if (kiesModus) toast('Tik op de kaart op het eindpunt'); if (kiesModus) { $('#paneel').hidden = true } },
  'start-eind-weg': () => wijzigPlan((p) => { p.start = null; p.eind = null; p.vias = {} }),
  'hut-omhoog': (d) => wijzigPlan((p) => { const i = Number(d.i); [p.huts[i - 1], p.huts[i]] = [p.huts[i], p.huts[i - 1]]; p.vias = {} }),
  'hut-omlaag': (d) => wijzigPlan((p) => { const i = Number(d.i); [p.huts[i + 1], p.huts[i]] = [p.huts[i], p.huts[i + 1]]; p.vias = {} }),
  'hut-weg': (d) => wijzigPlan((p) => { p.huts.splice(Number(d.i), 1); p.vias = {} }),
  'etappe-kies': (d) => {
    const i = Number(d.i)
    actieveEtappe = actieveEtappe === i ? null : i
    altAan = false
    tekenTocht()
    renderPaneel({ behoudScroll: true })
    const pts = berekend.etappes[i]?.segmenten?.flatMap((s) => s.lijn)
    if (actieveEtappe != null && pts) kaart.pas(pts, { paddingBottomRight: [20, paneelRuimte()], paddingTopLeft: [20, 70] })
  },
  'alt-toon': () => { altAan = !altAan; tekenTocht(); renderPaneel({ behoudScroll: true }) },
  'vias-wis': (d) => wijzigPlan((p) => { delete p.vias[Number(d.i)] }),
  gpx: (d) => gpx(d.dag),
  basis: (d) => { S.apparaat.basis = d.waarde; kaart.zetBasis(d.waarde); opslaan(); renderPaneel({ behoudScroll: true }) },
  gebied: (d) => { sluitPaneel(); if (d.id !== pack.meta.id) laadGebied(d.id) },
  'sync-start': () => {
    const u = $('#sync-url').value.trim().replace(/\/+$/, '')
    if (!/^https:\/\/\S+$/.test(u)) { toast('Vul het https-adres van je worker in.'); return }
    syncCfg = { u, r: nieuweCode(), rev: '' }
    bewaarSync(syncCfg)
    syncServer = null
    syncNu()
    renderPaneel()
  },
  'sync-nu': () => syncNu(),
  'sync-stop': () => { if (confirm('Ontkoppelen? Je tochten blijven op dit toestel staan.')) { syncCfg = { u: '', r: '', rev: '' }; bewaarSync(syncCfg); syncStatus = ''; clearTimeout(syncTimer); renderPaneel() } },
  'koppel-deel': async () => {
    const link = maakKoppel(location.origin + location.pathname, syncCfg)
    try {
      if (navigator.share) { await navigator.share({ title: 'Huttenkaart', text: 'Koppel met mijn Huttenkaart:', url: link }); return }
    } catch (e) { if (e?.name === 'AbortError') return }
    try { await navigator.clipboard.writeText(link); toast('Koppel-link gekopieerd') } catch { prompt('Kopieer deze link:', link) }
  },
  export: exportBackup,
  import: () => $('#import-bestand').click(),
  nieuw: () => open('nieuw', 0, { hoog: false }),
  bijwerken: () => nuBijwerken(),
}

document.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-actie], [data-toast], #lagen-knop, #gebied-knop, #paneel-dicht, #paneel-stand, #nav button')
  if (!t) return
  if (t.id === 'lagen-knop') return open('lagen', null)
  if (t.id === 'gebied-knop') return open('gebied', null)
  if (t.id === 'paneel-dicht') return sluitPaneel()
  if (t.id === 'paneel-stand') { paneelHoog = !paneelHoog; return renderPaneel({ behoudScroll: true }) }
  if (t.dataset.tab && t.closest('#nav')) return gaNaarTab(t.dataset.tab)
  if (t.dataset.toast) { const a = toast.actie; $('#toast').hidden = true; if (a?.id === 'tocht') gaNaarTab('tocht'); return }
  const f = acties[t.dataset.actie]
  if (f) f(t.dataset)
})

document.addEventListener('submit', (ev) => {
  if (ev.target.id === 'ontdek-form') { ev.preventDefault(); stelVoor() }
})

document.addEventListener('input', (ev) => {
  const el = ev.target
  if (el.id === 'start-zoek') {
    ontdek.zoek = el.value
    ontdek.startPunt = ontdek.startPunt && ontdek.startPunt.naam === el.value ? ontdek.startPunt : null
    ontdek.zoekLijst = zoekStart(el.value)
    const lijst = $('#zoek-lijst')
    if (lijst) lijst.innerHTML = Sch.zoekLijstHtml(ontdek.zoekLijst)
  } else if (el.type === 'range') {
    const label = document.querySelector(`label[for="${el.id}"] b`)
    if (label && bijwerkLabel[el.id]) label.textContent = bijwerkLabel[el.id](el.value)
  } else if (el.id === 'tocht-naam') zetVeld('naam', el.value)
  else if (el.id === 'tocht-notitie') zetVeld('notitie', el.value)
  else if (el.id === 'mijn-naam') { S.apparaat.ik = el.value; opslaan() }
})

document.addEventListener('change', (ev) => {
  const el = ev.target
  if (el.id === 'opt-uren') { S.apparaat.opties.maxUurPerDag = Number(el.value); opslaan() }
  else if (el.id === 'eigen-graad') zetEigenGraad(el.value === '' ? null : Number(el.value))
  else if (el.id === 'opt-graad') zetProfiel({ maxFerrata: Number(el.value) })
  else if (el.id === 'opt-sac') zetProfiel({ maxSac: Number(el.value) })
  else if (el.id === 'opt-tempo') zetProfiel({ tempo: Number(el.value) })
  else if (el.id === 'opt-onbekend') zetProfiel({ onbekendFerrata: el.checked })
  else if (el.id === 'opt-hoogte') { S.apparaat.opties.maxHoogte = Number(el.value); opslaan() }
  else if (el.id === 'opt-onbemand') { S.apparaat.opties.onbemand = el.checked; opslaan() }
  else if (el.id === 'netwerk-uren') { S.apparaat.netwerkUren = Number(el.value); opslaan(); herberekenNetwerk() }
  else if (el.dataset.laag) {
    S.apparaat.lagen[el.dataset.laag] = el.checked
    opslaan()
    kaart.zetLagen(S.apparaat.lagen)
    if (el.dataset.laag === 'netwerk') herberekenNetwerk(true)
  } else if (el.id === 'import-bestand' && el.files[0]) importBackup(el.files[0])
})

// ---------------- Start ----------------
async function start() {
  try {
    regios = await haal('data/regios.json')
  } catch {
    toast('Kon de gebieden niet laden.')
    return
  }
  kaart = maakKaart($('#kaart'), kaartCb)
  kaart.zetBasis(S.apparaat.basis)
  const id = regios.some((r) => r.id === S.apparaat.gebied) ? S.apparaat.gebied : regios[0].id
  await laadGebied(id)
  registreer()
  // Blijvende opslag aanvragen en de status onthouden (Tarapp-afspraak).
  try {
    S.apparaat.persistent = (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false
  } catch { /* geen ondersteuning */ }
  if (eersteStart) S.apparaat.seenVersion = String(APP_VERSION)
  opslaan()
  koppelUitLink()
  if (syncCfg.u) syncNu()
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && syncCfg.u) syncNu() })
  if (Number(S.apparaat.seenVersion || 0) < APP_VERSION) {
    open('nieuw', Number(S.apparaat.seenVersion || 0))
    S.apparaat.seenVersion = String(APP_VERSION)
    opslaan()
  }
  window.__huttenkaart = { S, rek, kaartCb, get pack() { return pack }, get kaart() { return kaart }, acties, open, gaNaarTab, get huidig() { return huidig }, get berekend() { return berekend } }
  document.body.dataset.klaar = '1'
}

start()
