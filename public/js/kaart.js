// De kaart (Leaflet, zelf gehost) met alle lagen voor de hele Alpen. Dit bestand tekent alleen; data komt via
// callbacks (tegels, punten, netwerk) en rekenen gebeurt in de worker.
import { ferrataKleur, sacKleur, WEG_KLEUR, HUT_KLEUR, VOORSTEL_KLEUR } from './kleuren.js'
import { F_ONBEKEND, rangVanCode, ferrataLabel } from './graad.js'
import { tegelsIn } from './tegels.js'

const L = globalThis.L

export const BASIS = {
  topo: { naam: 'Topo', url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png', opties: { maxZoom: 17, attribution: 'Kaartdata © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers, SRTM | Weergave © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)' } },
  osm: { naam: 'Standaard', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', opties: { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers' } },
}
const WMT = { url: 'https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png', opties: { maxZoom: 17, opacity: 0.8, attribution: 'Routes © <a href="https://hiking.waymarkedtrails.org">Waymarked Trails</a> (CC-BY-SA)' } }

// Vanaf welke zoom een laag zichtbaar is (lager = te druk of te veel data)
const ZOOM = { hutten: 7, ferrataPunten: 8, ferrataLijnen: 12, paden: 13, eten: 12, toppen: 11, liften: 10, ov: 12, parkeren: 13, gletsjers: 10, netwerk: 9 }

export { HUT_KLEUR, VOORSTEL_KLEUR }
const hutKleur = (h) => (!h.bemand ? HUT_KLEUR.onbemand : ['prive', 'anders', 'gemeente', null, undefined].includes(h.club) ? HUT_KLEUR.prive : HUT_KLEUR.club)
const esc = (s) => String(s ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c])

/** Tegel-JSON → lijnen om te tekenen (gecachet per tegel). */
function decodeer(t) {
  if (t._lijnen) return t._lijnen
  const nx = []
  const ny = []
  let x = 0
  let y = 0
  for (let i = 0; i < t.nodes.dx.length; i++) { x += t.nodes.dx[i]; y += t.nodes.dy[i]; nx.push(x / 1e7); ny.push(y / 1e7) }
  const E = t.edges
  const gx = []
  const gy = []
  let px = 0
  let py = 0
  for (let i = 0; i < E.gx.length; i++) { px += E.gx[i]; py += E.gy[i]; gx.push(px / 1e5); gy.push(py / 1e5) }
  const ferrata = []
  const paden = []
  for (let e = 0; e < E.a.length; e++) {
    const ll = [[ny[E.a[e]], nx[E.a[e]]]]
    for (let i = E.gs[e]; i < E.gs[e + 1]; i++) ll.push([gy[i], gx[i]])
    ll.push([ny[E.b[e]], nx[E.b[e]]])
    if (E.f[e]) ferrata.push({ ll, rang: E.f[e] === F_ONBEKEND ? null : rangVanCode(E.f[e]), fid: E.fr?.[e] ? E.fr[e] - 1 : -1, naam: t.namen[E.n[e]] })
    else paden.push({ ll, sac: E.s[e], k: E.k[e], gl: E.gl?.[e] || 0 })
  }
  t._lijnen = { ferrata, paden }
  return t._lijnen
}

export function maakKaart(el, cb) {
  const map = L.map(el, { zoomControl: false, preferCanvas: true, zoomSnap: 0.5, minZoom: 6, maxZoom: 17 })
  map.setView([46.5, 10.5], 7)
  L.control.zoom({ position: 'bottomright' }).addTo(map)
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map)
  map.attributionControl.setPrefix(false)
  const canvas = L.canvas({ padding: 0.3, tolerance: 6 })
  const groep = {}
  for (const k of ['regios', 'gletsjers', 'paden', 'netwerk', 'ferrata', 'liften', 'toppen', 'parkeren', 'ov', 'eten', 'hutten', 'voorstellen', 'tochtAlt', 'tocht', 'tochtPunten', 'markering']) groep[k] = L.layerGroup().addTo(map)
  let focus = false
  let regioModus = false // gebieden kiezen: hutten pas vanaf zoom 9, anders verdrinken de gebieden erin // tocht of voorstellen in beeld: overige hutten gedimd, zodat de route opvalt
  let lagen = {}
  let basisLaag = null
  let wmtLaag = null
  let data = null
  let netwerkProfiel = 'ferrata-c'

  function zetBasis(naam) {
    if (basisLaag) map.removeLayer(basisLaag)
    const b = BASIS[naam] || BASIS.topo
    basisLaag = L.tileLayer(b.url, b.opties).addTo(map)
    basisLaag.bringToBack()
  }

  // ---- Globale lagen (één keer) ----
  function tekenHutten() {
    groep.hutten.clearLayers()
    if (!lagen.hutten || !data || map.getZoom() < (regioModus ? 9 : ZOOM.hutten)) return
    const b = map.getBounds().pad(0.2)
    for (const h of data.hutten) {
      if (!b.contains([h.lat, h.lon])) continue
      const m = L.circleMarker([h.lat, h.lon], { renderer: canvas, radius: (map.getZoom() >= 11 ? 6 : 4) - (focus ? 1 : 0), color: '#fff', weight: focus ? 1 : 1.5, opacity: focus ? 0.6 : 1, fillColor: hutKleur(h), fillOpacity: focus ? 0.5 : 1 })
      m.bindTooltip(`${esc(h.naam)}${h.hoogte ? ` · ${h.hoogte} m` : ''}`, { direction: 'top', offset: [0, -4] })
      m.on('click', (ev) => { L.DomEvent.stopPropagation(ev); cb.onHut?.(h.id) })
      m.addTo(groep.hutten)
    }
  }
  function tekenFerrataPunten() {
    if (!data || map.getZoom() >= ZOOM.ferrataLijnen || map.getZoom() < (regioModus ? 9 : ZOOM.ferrataPunten)) return
    const b = map.getBounds().pad(0.2)
    for (const f of data.ferratas) {
      if (!f.instap || !b.contains([f.instap[1], f.instap[0]])) continue
      // Driehoek in plaats van rondje: anders lijkt een ferrata (oranje/rood) op een particuliere hut
      const [lon, lat] = f.instap
      const dx = 6.5 * (360 / (256 * 2 ** map.getZoom()))
      const dy = dx * Math.cos((lat * Math.PI) / 180)
      const m = L.polygon([[lat + dy, lon], [lat - dy * 0.7, lon - dx * 0.95], [lat - dy * 0.7, lon + dx * 0.95]], { renderer: canvas, color: '#fff', weight: 1.5, opacity: focus ? 0.6 : 1, fillColor: ferrataKleur(f.rang), fillOpacity: focus ? 0.5 : 1 })
      m.bindTooltip(`${esc(f.naam || 'Via ferrata')} · ${ferrataLabel(f.rang)}`, { direction: 'top' })
      m.on('click', (ev) => { L.DomEvent.stopPropagation(ev); cb.onFerrata?.(f.i) })
      m.addTo(groep.ferrata)
    }
  }
  function tekenLiften() {
    groep.liften.clearLayers()
    if (!lagen.liften || !data || map.getZoom() < ZOOM.liften) return
    const b = map.getBounds().pad(0.2)
    for (const l of data.liften) {
      if (!b.contains([l.dal[1], l.dal[0]]) && !b.contains([l.berg[1], l.berg[0]])) continue
      const lijn = L.polyline([[l.dal[1], l.dal[0]], [l.berg[1], l.berg[0]]], { renderer: canvas, color: '#1f6f8b', weight: 2.5, dashArray: '6 4' })
      lijn.bindTooltip(`${esc(l.naam || 'Lift')} (${l.soort})${l.hoogteDal && l.hoogteBerg ? ` · ${l.hoogteDal}–${l.hoogteBerg} m` : ''}`)
      lijn.on('click', (ev) => { L.DomEvent.stopPropagation(ev); cb.onLift?.(l.id) })
      lijn.addTo(groep.liften)
    }
  }

  // ---- Lagen per tegel (pas bij inzoomen) ----
  let teller = 0
  async function tekenTegels() {
    const mijn = ++teller
    const z = map.getZoom()
    const b = map.getBounds()
    const bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]
    const namen = tegelsIn(bbox)
    const ferrataLijnen = lagen.ferrata && z >= ZOOM.ferrataLijnen
    const paden = lagen.paden && z >= ZOOM.paden
    const punten = z >= Math.min(ZOOM.eten, ZOOM.toppen, ZOOM.ov) && (lagen.eten || lagen.toppen || lagen.ov || lagen.parkeren || lagen.gletsjers)
    const netwerk = lagen.netwerk && z >= ZOOM.netwerk
    const tegels = (ferrataLijnen || paden) && namen.length <= 12 ? (await Promise.all(namen.map((n) => cb.tegel(n).catch(() => null)))).filter(Boolean) : []
    const pts = punten && namen.length <= 16 ? (await Promise.all(namen.map((n) => cb.punten(n).catch(() => null)))).filter(Boolean) : []
    const net = netwerk && namen.length <= 40 ? (await Promise.all(namen.map((n) => cb.netwerk(netwerkProfiel, n).catch(() => null)))).filter(Boolean) : []
    if (mijn !== teller) return
    for (const k of ['paden', 'ferrata', 'eten', 'toppen', 'ov', 'parkeren', 'gletsjers', 'netwerk']) groep[k].clearLayers()
    const bb = b.pad(0.1)
    const inBeeld = (ll) => ll.some((p) => bb.contains(p))
    for (const t of tegels) {
      const d = decodeer(t)
      if (paden) for (const p of d.paden) {
        if (p.k >= 3 && p.k <= 5) continue
        if (!inBeeld(p.ll)) continue
        L.polyline(p.ll, { renderer: canvas, color: p.k === 7 ? '#1f6f8b' : p.gl > 25 ? '#5aa9d6' : sacKleur(p.sac), weight: p.sac >= 3 ? 2.6 : 2, opacity: focus ? 0.35 : 0.85, dashArray: p.k === 2 || p.k === 6 ? '2 3' : !p.sac ? '4 3' : null, interactive: false }).addTo(groep.paden)
      }
      if (ferrataLijnen) for (const f of d.ferrata) {
        if (!inBeeld(f.ll)) continue
        if (!focus) L.polyline(f.ll, { renderer: canvas, color: '#fff', weight: 7, opacity: 0.9, interactive: false }).addTo(groep.ferrata)
        const lijn = L.polyline(f.ll, { renderer: canvas, color: ferrataKleur(f.rang), weight: focus ? 3 : 4.5, opacity: focus ? 0.5 : 1 })
        lijn.bindTooltip(`${esc(f.naam || 'Via ferrata')} · ${ferrataLabel(f.rang)}`, { sticky: true })
        lijn.on('click', (ev) => { L.DomEvent.stopPropagation(ev); if (f.fid >= 0) cb.onFerrata?.(f.fid) })
        lijn.addTo(groep.ferrata)
      }
    }
    if (!ferrataLijnen && lagen.ferrata) tekenFerrataPunten()
    for (const p of pts) {
      if (lagen.gletsjers && z >= ZOOM.gletsjers) for (const g of p.gletsjers || []) L.polygon(g.r.map((q) => [q[1], q[0]]), { renderer: canvas, color: '#3b8fc4', weight: 1, fillColor: '#bfe0f2', fillOpacity: 0.45, interactive: false }).addTo(groep.gletsjers)
      if (lagen.toppen && z >= ZOOM.toppen) for (const t of p.toppen) {
        if (!bb.contains([t.lat, t.lon]) || (z < 13 && !t.prominent)) continue
        L.circleMarker([t.lat, t.lon], { renderer: canvas, radius: 3.5, color: '#5a4636', weight: 1, fillColor: '#8a6d55', fillOpacity: 1 }).bindTooltip(`▲ ${esc(t.naam)}${t.hoogte ? ` ${t.hoogte} m` : ''}`, { direction: 'top' }).on('click', (ev) => { L.DomEvent.stopPropagation(ev); cb.onTop?.(t) }).addTo(groep.toppen)
      }
      if (lagen.eten && z >= ZOOM.eten) for (const e of p.eten) {
        if (!bb.contains([e.lat, e.lon])) continue
        L.circleMarker([e.lat, e.lon], { renderer: canvas, radius: 4.5, color: '#fff', weight: 1.2, fillColor: HUT_KLEUR.eten, fillOpacity: 1 }).bindTooltip(`🍴 ${esc(e.naam)}`, { direction: 'top' }).on('click', (ev) => { L.DomEvent.stopPropagation(ev); cb.onEten?.(e) }).addTo(groep.eten)
      }
      for (const t of p.toegang) {
        if (!bb.contains([t.lat, t.lon])) continue
        if (t.soort === 'ov' && lagen.ov && z >= ZOOM.ov) L.circleMarker([t.lat, t.lon], { renderer: canvas, radius: 4, color: '#fff', weight: 1, fillColor: '#2b5fa3', fillOpacity: 1 }).bindTooltip(`🚌 ${esc(t.naam)}`, { direction: 'top' }).on('click', (ev) => { L.DomEvent.stopPropagation(ev); cb.onToegang?.(t) }).addTo(groep.ov)
        if (t.soort === 'parkeer' && lagen.parkeren && z >= ZOOM.parkeren) L.circleMarker([t.lat, t.lon], { renderer: canvas, radius: 4, color: '#fff', weight: 1, fillColor: '#4a4f57', fillOpacity: 1 }).bindTooltip(`P ${esc(t.naam || 'Parkeerplaats')}`, { direction: 'top' }).on('click', (ev) => { L.DomEvent.stopPropagation(ev); cb.onToegang?.(t) }).addTo(groep.parkeren)
      }
    }
    for (const n of net) for (const v of n.verbindingen) {
      if (!inBeeld(v.lijn.map((q) => [q[1], q[0]]))) continue
      const kleur = v.f != null ? ferrataKleur(v.f) : sacKleur(v.sac)
      L.polyline(v.lijn.map((q) => [q[1], q[0]]), { renderer: canvas, color: kleur, weight: 3, opacity: 0.55 }).bindTooltip(`${v.u.toString().replace('.', ',')} u · ${v.km.toString().replace('.', ',')} km · ↑${v.op} ↓${v.af}${v.f != null ? ` · ferrata ${ferrataLabel(v.f)}` : ''}`, { sticky: true }).addTo(groep.netwerk)
    }
  }

  function alles() {
    groep.ferrata.clearLayers()
    tekenHutten()
    tekenLiften()
    tekenTegels()
  }
  map.on('moveend', alles)
  // De kaarthoogte verandert met de panelen (vooral op de telefoon): dan opnieuw meten en tekenen.
  if (globalThis.ResizeObserver) new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true })).observe(el)
  map.on('click', (ev) => cb.onKaartKlik?.(ev.latlng.lng, ev.latlng.lat))

  // ---- De tocht ----
  function tekenTocht(t, { actief = null } = {}) {
    groep.tocht.clearLayers()
    groep.tochtAlt.clearLayers()
    groep.tochtPunten.clearLayers()
    if (!t) return
    t.etappes.forEach((e, i) => {
      if (!e.segmenten) return
      const dik = actief == null || actief === i
      for (const s of e.segmenten) {
        const ll = s.lijn.map((q) => [q[1], q[0]])
        L.polyline(ll, { color: '#fff', weight: dik ? 9 : 6, opacity: 0.9, interactive: false }).addTo(groep.tocht)
        const kleur = s.ferrata != null ? ferrataKleur(s.ferrata < 0 ? null : s.ferrata) : dik ? '#c2582a' : '#d98a62'
        L.polyline(ll, { color: kleur, weight: dik ? 5.5 : 3.5, opacity: dik ? 1 : 0.75 }).on('click', (ev) => { L.DomEvent.stopPropagation(ev); cb.onEtappe?.(i) }).addTo(groep.tocht)
      }
      if (actief === i && e.alt?.lijn) L.polyline(e.alt.lijn.map((q) => [q[1], q[0]]), { color: '#5d665f', weight: 4, dashArray: '6 6', opacity: 0.85 }).bindTooltip('Wandelalternatief').addTo(groep.tochtAlt)
      if (actief === i && e.lift?.lijn) L.polyline(e.lift.lijn.map((q) => [q[1], q[0]]), { color: '#1f6f8b', weight: 4, dashArray: '2 6', opacity: 0.9 }).bindTooltip('Met lift').addTo(groep.tochtAlt)
      for (const x of e.doorgang || e.ingangen || []) {
        L.circleMarker([x.lat, x.lon], { radius: 6, color: '#fff', weight: 2, fillColor: ferrataKleur(x.rang), fillOpacity: 1 }).bindTooltip(`Instap ${esc(x.ferrata?.naam || x.naam || 'via ferrata')} (${ferrataLabel(x.rang)})`).addTo(groep.tochtPunten)
      }
      if (actief === i) for (const l of e.lunch || []) L.marker([l.lat, l.lon], { icon: L.divIcon({ className: '', html: '<div class="start-pin" style="background:#d08a1e">🍴</div>', iconSize: [26, 22], iconAnchor: [13, 11] }) }).bindTooltip(`Lunch: ${esc(l.naam)}${l.omweg ? ` (+${l.omweg} min)` : ''}`).addTo(groep.tochtPunten)
    })
    const eerste = t.etappes.find((e) => e.van)
    if (eerste?.van) L.marker([eerste.van.lat, eerste.van.lon], { icon: L.divIcon({ className: '', html: '<div class="start-pin">Start</div>', iconSize: [44, 22], iconAnchor: [22, 11] }) }).addTo(groep.tochtPunten)
    const laatste = t.etappes.at(-1)?.naar
    if (laatste && !laatste.hut && (!eerste?.van || Math.abs(laatste.lat - eerste.van.lat) + Math.abs(laatste.lon - eerste.van.lon) > 0.002)) L.marker([laatste.lat, laatste.lon], { icon: L.divIcon({ className: '', html: '<div class="start-pin" style="background:#8a1c22">Eind</div>', iconSize: [40, 22], iconAnchor: [20, 11] }) }).addTo(groep.tochtPunten)
    t.etappes.forEach((e, i) => {
      if (!e.naar?.hut) return
      L.marker([e.naar.lat, e.naar.lon], { icon: L.divIcon({ className: '', html: `<div class="nummer-pin">${i + 1}</div>`, iconSize: [24, 24], iconAnchor: [12, 12] }) }).bindTooltip(`Nacht ${i + 1}: ${esc(e.naar.naam)}`).on('click', () => cb.onHut?.(e.naar.id)).addTo(groep.tochtPunten)
    })
  }

  // ---- Gebieden om uit te kiezen (vóór het zoeken), als puzzelstukken over de kaart ----
  // lijst: [{id, naam, lon, lat, km, ring, vulkleur, waarde (0–1), info (html), gedimd}]
  let regioArgs = null
  map.on('zoomend', () => { if (regioArgs) tekenRegios(...regioArgs) })
  function tekenRegios(lijst, opties = {}) {
    const { actief = null } = opties
    regioArgs = lijst?.length ? [lijst, opties] : null
    // Ingezoomd (vanaf zoom 10) lichter, zodat de kaart onder het gebied leesbaar blijft
    const f = map.getZoom() >= 10 ? 0.35 : map.getZoom() >= 9 ? 0.65 : 1
    groep.regios.clearLayers()
    if (regioModus !== !!lijst?.length) { regioModus = !!lijst?.length; alles() }
    if (!lijst?.length) return
    for (const r of lijst) {
      const op = r.id === actief
      const vorm = r.ring?.length ? L.polygon(r.ring.map(([lon, lat]) => [lat, lon]), {}) : L.circle([r.lat, r.lon], { radius: r.km * 1000 })
      vorm.setStyle({ color: '#fff', weight: op ? 3.5 : 2, opacity: r.gedimd ? 0.5 : 0.95, fillColor: r.vulkleur, fillOpacity: (r.gedimd ? 0.08 : op ? 0.6 : r.vulOpacity ?? 0.45) * f })
      vorm.bindTooltip(r.info || esc(r.naam), { sticky: true, direction: 'top', className: 'regio-tip' })
      vorm.on('click', (ev) => { L.DomEvent.stopPropagation(ev); cb.onRegio?.(r.id) })
      vorm.on('mouseover', () => { if (!op && !r.gedimd) vorm.setStyle({ fillOpacity: 0.62 * f }) })
      vorm.on('mouseout', () => { if (!op && !r.gedimd) vorm.setStyle({ fillOpacity: (r.vulOpacity ?? 0.45) * f }) })
      vorm.addTo(groep.regios)
      // Het echte zoekgebied (cirkel rond het midden) bij het gekozen gebied
      if (op) L.circle([r.lat, r.lon], { radius: r.km * 1000, color: '#1f2420', weight: 2, dashArray: '6 5', fill: false, interactive: false }).addTo(groep.regios)
      if (!r.gedimd) L.marker([r.lat, r.lon], { interactive: false, icon: L.divIcon({ className: '', html: `<div class="regio-label${op ? ' regio-label--actief' : ''}">${esc(r.naam)}</div>`, iconSize: [150, 20], iconAnchor: [75, 10] }) }).addTo(groep.regios)
    }
  }

  // ---- Voorstellen (meerdere tochten tegelijk, elk een eigen kleur en nummer) ----
  function tekenVoorstellen(lijst, { actief = null, licht = null } = {}) {
    groep.voorstellen.clearLayers()
    if (!lijst?.length) return
    const nadruk = licht ?? actief
    const volgorde = lijst.map((t, i) => i).sort((a, b) => (a === nadruk) - (b === nadruk)) // de gekozene bovenop
    for (const i of volgorde) {
      const t = lijst[i]
      const kleur = VOORSTEL_KLEUR[i % VOORSTEL_KLEUR.length]
      const op = nadruk == null || nadruk === i
      for (const e of t.etappes) {
        if (!e.lijn?.length) continue
        const ll = e.lijn.map((q) => [q[1], q[0]])
        if (op) L.polyline(ll, { color: '#fff', weight: nadruk === i ? 9 : 6, opacity: 0.85, interactive: false }).addTo(groep.voorstellen)
        L.polyline(ll, { color: kleur, weight: nadruk === i ? 5 : op ? 3.5 : 3, opacity: op ? 1 : 0.6 })
          .bindTooltip(`Voorstel ${i + 1}: ${esc(t.plan.start?.naam || '')}`, { sticky: true })
          .on('click', (ev) => { L.DomEvent.stopPropagation(ev); cb.onVoorstel?.(i) })
          .addTo(groep.voorstellen)
      }
      // Nummer bij de eerste hut; bij de gekozene ook de nachten genummerd
      const p0 = t.hutPunten?.[0]
      if (p0) L.marker([p0[1], p0[0]], { icon: L.divIcon({ className: '', html: `<div class="voorstel-pin" style="background:${kleur}">${i + 1}</div>`, iconSize: [22, 22], iconAnchor: [11, 11] }), opacity: op ? 1 : 0.6, zIndexOffset: nadruk === i ? 500 : 0 })
        .bindTooltip(`Voorstel ${i + 1}`).on('click', () => cb.onVoorstel?.(i)).addTo(groep.voorstellen)
      if (nadruk === i) {
        t.hutPunten.forEach((q, n) => {
          if (n === 0) return
          L.circleMarker([q[1], q[0]], { radius: 5, color: '#fff', weight: 2, fillColor: kleur, fillOpacity: 1 }).bindTooltip(`Nacht ${n + 1}: ${esc(t.hutNamen?.[n] || '')}`).addTo(groep.voorstellen)
        })
        const s = t.plan.start
        if (s) L.marker([s.lat, s.lon], { icon: L.divIcon({ className: '', html: '<div class="start-pin">Start</div>', iconSize: [44, 22], iconAnchor: [22, 11] }) }).addTo(groep.voorstellen)
      }
    }
  }
  const omvang = (lijsten) => {
    let w = Infinity; let z = Infinity; let o = -Infinity; let n = -Infinity
    for (const l of lijsten) for (const q of l) { w = Math.min(w, q[0]); z = Math.min(z, q[1]); o = Math.max(o, q[0]); n = Math.max(n, q[1]) }
    return Number.isFinite(w) ? [w, z, o, n] : null
  }

  function markeer(lon, lat, tekst) {
    groep.markering.clearLayers()
    if (lon == null) return
    L.circleMarker([lat, lon], { radius: 11, color: '#c2582a', weight: 3, fill: false }).addTo(groep.markering)
    if (tekst) L.tooltip({ permanent: true, direction: 'top', offset: [0, -10] }).setLatLng([lat, lon]).setContent(esc(tekst)).addTo(groep.markering)
  }

  return {
    map,
    zetData(d) { data = d; alles() },
    zetBasis,
    zetLagen(l, profielNaam) {
      lagen = { ...l }
      if (profielNaam) netwerkProfiel = profielNaam
      if (l.wmt && !wmtLaag) wmtLaag = L.tileLayer(WMT.url, WMT.opties).addTo(map)
      if (!l.wmt && wmtLaag) { map.removeLayer(wmtLaag); wmtLaag = null }
      alles()
    },
    tekenTocht,
    tekenVoorstellen,
    tekenRegios,
    omvang,
    zetFocus(aan) { if (focus !== !!aan) { focus = !!aan; alles() } },
    markeer,
    passend(bbox, opties = {}) { map.fitBounds([[bbox[1], bbox[0]], [bbox[3], bbox[2]]], { padding: [30, 30], ...opties }) },
    vlieg(lon, lat, z = 13) { map.setView([lat, lon], z) },
    bbox() { const b = map.getBounds(); return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] },
    ververs() { map.invalidateSize(); alles() },
  }
}

export const LEGENDA = { ferrata: [0, 1, 2, 3, 4, 5, 6], sac: [1, 2, 3, 4, 5, 6] }
export { WEG_KLEUR }
