// De kaart (Leaflet, zelf gehost) met alle lagen. Dit bestand tekent alleen;
// het rekenen gebeurt in graaf.js, etappe.js en de worker.
import { EIGENAAR_KLEUR, ferrataKleur, sacKleur, WEG_KLEUR } from './kleuren.js'
import { F_ONBEKEND, rangVanCode } from './graad.js'

const L = globalThis.L

export const BASIS = {
  topo: {
    naam: 'Topo',
    url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
    opties: { maxZoom: 17, attribution: 'Kaartdata © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers, SRTM | Weergave © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)' },
  },
  osm: {
    naam: 'Standaard',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    opties: { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers' },
  },
}
const WMT = {
  url: 'https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png',
  opties: { maxZoom: 17, opacity: 0.85, attribution: 'Routes © <a href="https://hiking.waymarkedtrails.org">Waymarked Trails</a> (CC-BY-SA)' },
}

const SOORT_NAAM = { top: 'Top', pas: 'Pas', lift: 'Lift', ov: 'Halte', parkeer: 'Parkeerplaats', dorp: 'Dorp' }
const POI_KLEUR = { top: '#6b5b4a', pas: '#8a7a64', lift: '#1f6f8b', ov: '#2b5fa3', parkeer: '#4a4f57', dorp: '#7a6a8a' }

const esc = (s) => String(s ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c])

export function maakKaart(el, cb) {
  const map = L.map(el, { zoomControl: false, attributionControl: true, preferCanvas: true, tap: true, zoomSnap: 0.5 })
  L.control.zoom({ position: 'topright' }).addTo(map)
  map.attributionControl.setPrefix(false)
  const canvas = L.canvas({ padding: 0.4, tolerance: 8 })
  let basisLaag = null
  let wmtLaag = null
  const groepen = {
    paden: L.layerGroup(),
    wegen: L.layerGroup(),
    ferrata: L.layerGroup(),
    hutten: L.layerGroup(),
    netwerk: L.layerGroup(),
    toppen: L.layerGroup(),
    liften: L.layerGroup(),
    dal: L.layerGroup(),
    bereik: L.layerGroup(),
    tocht: L.layerGroup(),
  }
  for (const k of ['paden', 'wegen', 'bereik', 'netwerk', 'ferrata', 'tocht', 'toppen', 'liften', 'dal', 'hutten']) groepen[k].addTo(map)
  let lagenAan = {}
  let g = null
  let data = null
  let randen = null
  let hutMarkers = new Map()

  const zichtbaar = (k, aan) => {
    if (aan) groepen[k].addTo(map)
    else map.removeLayer(groepen[k])
  }

  function zetBasis(naam) {
    if (basisLaag) map.removeLayer(basisLaag)
    const b = BASIS[naam] || BASIS.topo
    basisLaag = L.tileLayer(b.url, b.opties).addTo(map)
    basisLaag.bringToBack()
  }

  // ---- Paden en wegen: alleen wat in beeld is, om de telefoon niet te belasten ----
  function bouwRanden() {
    randen = new Float32Array(g.m * 4)
    for (let e = 0; e < g.m; e++) {
      const p = g.punten(e * 2)
      let x0 = 180, y0 = 90, x1 = -180, y1 = -90
      for (const q of p) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1] }
      randen.set([x0, y0, x1, y1], e * 4)
    }
  }
  const MAX_BOGEN = 4500
  function tekenPaden() {
    groepen.paden.clearLayers()
    groepen.wegen.clearLayers()
    if (!g || !randen) return
    const zoom = map.getZoom()
    const b = map.getBounds().pad(0.1)
    const [w, s, o, n] = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]
    const toonPaden = lagenAan.paden && zoom >= 12
    const toonWegen = lagenAan.wegen && zoom >= 12
    if (!toonPaden && !toonWegen) return
    let aantal = 0
    for (let e = 0; e < g.m && aantal < MAX_BOGEN; e++) {
      if (g.E.f[e]) continue
      const i = e * 4
      if (randen[i + 2] < w || randen[i] > o || randen[i + 3] < s || randen[i + 1] > n) continue
      const k = g.E.k[e]
      const isWeg = k >= 3
      if (isWeg ? !toonWegen : !toonPaden) continue
      aantal++
      const ll = g.punten(e * 2).map((q) => [q[1], q[0]])
      const t = g.E.s[e]
      const lijn = L.polyline(ll, {
        renderer: canvas,
        color: isWeg ? WEG_KLEUR : sacKleur(t),
        weight: isWeg ? 1.6 : t >= 3 ? 3 : 2.2,
        opacity: isWeg ? 0.7 : 0.9,
        dashArray: k === 2 ? '2 3' : !t && !isWeg ? '4 3' : null,
        interactive: !isWeg,
      })
      if (!isWeg) lijn.on('click', () => cb.onPad?.(e, t))
      lijn.addTo(isWeg ? groepen.wegen : groepen.paden)
    }
  }
  map.on('moveend', tekenPaden)

  function tekenFerrata() {
    groepen.ferrata.clearLayers()
    for (let e = 0; e < g.m; e++) {
      const f = g.E.f[e]
      if (!f) continue
      const rang = f === F_ONBEKEND ? null : rangVanCode(f)
      const ll = g.punten(e * 2).map((q) => [q[1], q[0]])
      L.polyline(ll, { renderer: canvas, color: '#ffffff', weight: 8, opacity: 0.9, interactive: false }).addTo(groepen.ferrata)
      const lijn = L.polyline(ll, { renderer: canvas, color: ferrataKleur(rang), weight: 5, opacity: 1, dashArray: rang == null ? '6 5' : null })
      lijn.on('click', () => cb.onFerrata?.(e))
      lijn.addTo(groepen.ferrata)
    }
  }

  // ---- Hutten en overige punten ----
  const hutIcoon = (h, extra = '') =>
    L.divIcon({
      className: '',
      iconSize: [28, 28],
      iconAnchor: [14, 24],
      html: `<div class="hut hut--${h.soort === 'bemand' ? 'bemand' : 'onbemand'} ${h.n == null ? 'hut--los' : ''} ${extra}" style="--eig:${EIGENAAR_KLEUR[h.eigenaar?.klasse] || EIGENAAR_KLEUR.onbekend}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20 12 5l9 15z"/><path d="M9.5 20v-5h5v5"/></svg><span class="hut__naam">${esc(h.naam.split(' - ')[0])}</span></div>`,
    })

  function tekenHutten() {
    groepen.hutten.clearLayers()
    hutMarkers = new Map()
    for (const h of data.huts) {
      const m = L.marker([h.lat, h.lon], { icon: hutIcoon(h), title: h.naam, keyboard: true, riseOnHover: true })
      m.on('click', () => cb.onHut?.(h))
      m.addTo(groepen.hutten)
      hutMarkers.set(h.id, m)
    }
  }

  function tekenPoi() {
    groepen.toppen.clearLayers()
    groepen.liften.clearLayers()
    groepen.dal.clearLayers()
    for (const p of data.poi) {
      const doel = p.soort === 'top' || p.soort === 'pas' ? groepen.toppen : p.soort === 'lift' ? groepen.liften : groepen.dal
      const m = L.circleMarker([p.lat, p.lon], { renderer: canvas, radius: p.soort === 'top' ? 4 : 5, color: '#fff', weight: 1.5, fillColor: POI_KLEUR[p.soort], fillOpacity: 1 })
      m.on('click', () => cb.onPoi?.(p))
      m.bindTooltip(`${esc(p.naam)}${p.hoogte ? ` · ${p.hoogte} m` : ''}`, { direction: 'top', offset: [0, -4] })
      m.addTo(doel)
    }
    for (const l of data.liften || []) {
      L.polyline(l.lijn.map(([x, y]) => [y, x]), { renderer: canvas, color: '#1f6f8b', weight: 2, dashArray: '1 5', opacity: 0.9, interactive: false }).addTo(groepen.liften)
    }
  }

  function zetGebied(regio, gr, d) {
    g = gr
    data = d
    groepen.netwerk.clearLayers()
    groepen.bereik.clearLayers()
    groepen.tocht.clearLayers()
    // Inzoomen op waar de hutten zitten (10e–90e percentiel), niet op de hele uitsnede.
    const lons = d.huts.filter((h) => h.n != null).map((h) => h.lon).sort((x, y) => x - y)
    const lats = d.huts.filter((h) => h.n != null).map((h) => h.lat).sort((x, y) => x - y)
    const pct = (a, q) => a[Math.floor((a.length - 1) * q)]
    if (lons.length > 4) map.fitBounds([[pct(lats, 0.08), pct(lons, 0.08)], [pct(lats, 0.92), pct(lons, 0.92)]], { animate: false, padding: [20, 20] })
    else {
      const [w, s, o, n] = regio.bbox
      map.fitBounds([[s, w], [n, o]], { animate: false })
    }
    bouwRanden()
    tekenFerrata()
    tekenHutten()
    tekenPoi()
    tekenPaden()
  }

  function zetLagen(lagen) {
    lagenAan = lagen
    zichtbaar('ferrata', lagen.ferrata)
    zichtbaar('hutten', lagen.hutten)
    zichtbaar('netwerk', lagen.netwerk)
    zichtbaar('toppen', lagen.toppen)
    zichtbaar('liften', lagen.liften)
    zichtbaar('dal', lagen.dal)
    if (wmtLaag) { map.removeLayer(wmtLaag); wmtLaag = null }
    if (lagen.wmt) wmtLaag = L.tileLayer(WMT.url, WMT.opties).addTo(map)
    tekenPaden()
  }

  const klasseZoom = () => {
    map.getContainer().classList.toggle('labels', map.getZoom() >= 12)
    map.getContainer().classList.toggle('ver', map.getZoom() < 11)
  }
  map.on('zoomend', klasseZoom)
  klasseZoom()

  // ---- Netwerk, bereik, tocht ----
  function toonNetwerk(verbindingen, hutPerId) {
    groepen.netwerk.clearLayers()
    for (const v of verbindingen) {
      const a = hutPerId.get(v.a)
      const b = hutPerId.get(v.b)
      if (!a || !b) continue
      const s = v.ab || v.ba
      const kleur = s.ferrata ? ferrataKleur(s.maxFerrata) : sacKleur(s.maxSac || 1)
      const lijn = L.polyline([[a.lat, a.lon], [b.lat, b.lon]], {
        renderer: canvas,
        color: kleur,
        weight: s.ferrata ? 4 : 3,
        opacity: 0.8,
        dashArray: s.ferrata ? null : s.uren > 5 ? '3 6' : null,
      })
      lijn.on('click', () => cb.onVerbinding?.(v))
      lijn.addTo(groepen.netwerk)
    }
  }
  const wisNetwerk = () => groepen.netwerk.clearLayers()

  function toonBereik(res, hutPerId) {
    groepen.bereik.clearLayers()
    if (!res) return
    for (const e of res.bogen) {
      L.polyline(g.punten(e * 2).map((q) => [q[1], q[0]]), { renderer: canvas, color: '#2f6b4f', weight: 5, opacity: 0.25, interactive: false }).addTo(groepen.bereik)
    }
    for (const h of res.huts) {
      const hut = hutPerId.get(h.id)
      if (!hut) continue
      L.marker([hut.lat, hut.lon], { interactive: false, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="bereiklabel">${Math.floor(h.uren)}:${String(Math.round((h.uren % 1) * 60)).padStart(2, '0')}</div>` }) }).addTo(groepen.bereik)
    }
  }
  const wisBereik = () => groepen.bereik.clearLayers()

  /**
   * Een tocht op de kaart: per etappe de gekleurde lijn; de actieve etappe krijgt
   * een sleep-handvat. `alt` toont het wandelalternatief als grijze streeplijn.
   */
  function toonTocht(etappes, { actief = null, alt = null } = {}) {
    groepen.tocht.clearLayers()
    const alle = []
    etappes.forEach((e, i) => {
      if (!e.segmenten) return
      const isActief = actief == null || actief === i
      for (const s of e.segmenten) {
        const ll = s.lijn.map((q) => [q[1], q[0]])
        alle.push(...ll)
        L.polyline(ll, { renderer: canvas, color: '#ffffff', weight: 9, opacity: isActief ? 0.95 : 0.6, interactive: false }).addTo(groepen.tocht)
        L.polyline(ll, {
          renderer: canvas,
          color: s.ferrata != null ? ferrataKleur(s.ferrata === -1 ? null : s.ferrata) : sacKleur(s.sac),
          weight: s.ferrata != null ? 6 : 4.5,
          opacity: isActief ? 1 : 0.55,
          dashArray: s.ferrata === -1 ? '6 5' : null,
          interactive: false,
        }).addTo(groepen.tocht)
      }
      const mid = e.segmenten.flatMap((s) => s.lijn)[Math.floor(e.segmenten.flatMap((s) => s.lijn).length / 2)]
      if (mid) {
        L.marker([mid[1], mid[0]], {
          icon: L.divIcon({ className: '', iconSize: [28, 28], iconAnchor: [14, 14], html: `<div class="dagbol ${isActief ? 'dagbol--actief' : ''}">${i + 1}</div>` }),
          keyboard: false,
        }).on('click', () => cb.onEtappe?.(i)).addTo(groepen.tocht)
      }
    })
    if (alt) {
      L.polyline(alt.map((q) => [q[1], q[0]]), { renderer: canvas, color: '#5b6470', weight: 4, opacity: 0.9, dashArray: '2 7', lineCap: 'round', interactive: false }).addTo(groepen.tocht)
    }
    if (actief != null && etappes[actief]?.segmenten) {
      const pts = etappes[actief].segmenten.flatMap((s) => s.lijn)
      const mid = pts[Math.floor(pts.length / 2)]
      const handvat = L.marker([mid[1], mid[0]], {
        draggable: true,
        zIndexOffset: 1000,
        icon: L.divIcon({ className: '', iconSize: [40, 40], iconAnchor: [20, 20], html: '<div class="handvat" aria-label="Sleep de etappe naar een ander pad"><svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg></div>' }),
      })
      handvat.on('dragend', () => {
        const p = handvat.getLatLng()
        cb.onSleepVia?.(actief, [p.lng, p.lat])
      })
      handvat.addTo(groepen.tocht)
    }
    return alle
  }
  const wisTocht = () => groepen.tocht.clearLayers()

  function markeerHutten(ids) {
    for (const [id, m] of hutMarkers) {
      const h = data.huts.find((x) => x.id === id)
      m.setIcon(hutIcoon(h, ids.has(id) ? 'hut--gekozen' : ''))
    }
  }

  function pas(punten, opties = {}) {
    if (!punten.length) return
    map.fitBounds(L.latLngBounds(punten.map((p) => [p[1], p[0]])), { padding: [30, 30], maxZoom: 15, ...opties })
  }
  function vlieg(lon, lat, zoom = 14) {
    map.flyTo([lat, lon], zoom, { duration: 0.6 })
  }

  map.on('click', (e) => cb.onKaart?.([e.latlng.lng, e.latlng.lat]))

  return {
    map, zetBasis, zetGebied, zetLagen, toonNetwerk, wisNetwerk, toonBereik, wisBereik, toonTocht, wisTocht, markeerHutten, pas, vlieg,
    invalidate: () => map.invalidateSize(),
    soortNaam: (s) => SOORT_NAAM[s] || s,
    hertekenFerrata: tekenFerrata,
    tel: () => ({ netwerk: groepen.netwerk.getLayers().length, ferrata: groepen.ferrata.getLayers().length, hutten: groepen.hutten.getLayers().length, tocht: groepen.tocht.getLayers().length }),
  }
}
