// Opslag controleren en netjes maken. Kapotte of oudere data mag nooit crashen.
import { STANDAARD_PROFIEL } from './graaf.js'

export const SCHEMA = 1
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x)
const tekst = (x, max = 200) => (typeof x === 'string' ? x.slice(0, max) : '')
const getal = (x, d) => (Number.isFinite(x) ? x : d)

export function schoonProfiel(p) {
  const s = isObj(p) ? p : {}
  const modus = ['wandel', 'combi', 'ferrata'].includes(s.modus) ? s.modus : STANDAARD_PROFIEL.modus
  return {
    modus,
    maxFerrata: modus === 'wandel' ? null : Math.min(6, Math.max(0, getal(s.maxFerrata, STANDAARD_PROFIEL.maxFerrata))),
    maxSac: Math.min(6, Math.max(1, Math.round(getal(s.maxSac, STANDAARD_PROFIEL.maxSac)))),
    onbekendFerrata: s.onbekendFerrata === true || s.onbekendFerrata === 'ja' ? 'ja' : s.onbekendFerrata === 'afgeleid' ? 'afgeleid' : 'nee',
    gletsjer: !!s.gletsjer,
    gezekerd: s.gezekerd !== false,
    liften: !!s.liften,
    wegen: s.wegen !== false,
    asfaltMijden: !!s.asfaltMijden,
    ferrataKeuze: ['nodig', 'onderweg', '1', '2', '3'].includes(String(s.ferrataKeuze)) ? String(s.ferrataKeuze) : STANDAARD_PROFIEL.ferrataKeuze,
    toppen: ['0', '1', '2', '3', 'max'].includes(String(s.toppen)) ? String(s.toppen) : STANDAARD_PROFIEL.toppen,
    // 'alleen als nodig': ferrata telt 3× zo zwaar; bij 1,5 koos de router in de Rosengarten nog de Santner terwijl er een wandelroute is
    ferrataVoorkeur: String(s.ferrataKeuze) === 'nodig' ? 3 : getal(s.ferrataVoorkeur, STANDAARD_PROFIEL.ferrataVoorkeur) > 1.2 ? STANDAARD_PROFIEL.ferrataVoorkeur : Math.max(0.4, getal(s.ferrataVoorkeur, STANDAARD_PROFIEL.ferrataVoorkeur)),
    tempo: Math.min(1.6, Math.max(0.6, getal(s.tempo, 1))),
  }
}

const punt = (p) => {
  if (!isObj(p)) return null
  const type = ['hut', 'toegang', 'poi', 'punt'].includes(p.type) ? p.type : 'punt'
  const uit = { type, id: tekst(p.id, 40) || null, naam: tekst(p.naam, 80), lon: getal(p.lon, null), lat: getal(p.lat, null) }
  if (typeof p.soort === 'string') uit.soort = tekst(p.soort, 20)
  if (Array.isArray(p.g) && Number.isInteger(p.g[0]) && Number.isInteger(p.g[1])) uit.g = [p.g[0], p.g[1]]
  return uit
}

export function schoonPlan(p) {
  const s = isObj(p) ? p : {}
  const vias = {}
  const bron = Array.isArray(s.vias) ? Object.fromEntries(s.vias.map((v, i) => [String(i), v])) : s.vias
  if (isObj(bron)) {
    for (const [k, v] of Object.entries(bron)) {
      if (/^\d{1,2}$/.test(k) && Array.isArray(v)) vias[k] = v.filter((c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])).slice(0, 8).map((c) => [+c[0].toFixed(5), +c[1].toFixed(5)])
    }
  }
  return {
    start: punt(s.start),
    huts: Array.isArray(s.huts) ? s.huts.filter((h) => typeof h === 'string').slice(0, 30).map((h) => tekst(h, 40)) : [],
    eind: punt(s.eind),
    vias,
  }
}

const register = (r, schoon, d) => ({ w: schoon(r?.w ?? d), t: getal(r?.t, 0) })

export function schoonTocht(t) {
  if (!isObj(t) || typeof t.id !== 'string' || !t.id) return null
  const basis = { id: tekst(t.id, 40), gemaakt: getal(t.gemaakt, 0), door: tekst(t.door, 40) }
  if (t.weg) return { ...basis, weg: getal(t.weg, 1) }
  const v = isObj(t.v) ? t.v : {}
  return {
    ...basis,
    v: {
      naam: register(v.naam, (x) => tekst(x, 80), 'Nieuwe tocht'),
      gebied: register(v.gebied, (x) => tekst(x, 40), ''),
      plan: register(v.plan, schoonPlan, {}),
      profiel: register(v.profiel, schoonProfiel, {}),
      notitie: register(v.notitie, (x) => tekst(x, 2000), ''),
      // Nieuwe velden alleen als ze er zijn, zodat oudere tochten byte-gelijk blijven (sync vergelijkt kanoniek).
      ...(v.periode ? { periode: register(v.periode, (x) => ({ van: typeof x?.van === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.van) ? x.van : null }), {}) } : {}),
      ...(v.vorm ? { vorm: register(v.vorm, (x) => (x === 'lineair' ? 'lineair' : 'lus'), 'lus') } : {}),
      boek: register(v.boek, (x) => {
        const uit = {}
        if (isObj(x)) for (const [k, b] of Object.entries(x).slice(0, 40)) if (isObj(b)) uit[tekst(k, 40)] = { status: ['idee', 'gebeld', 'geboekt'].includes(b.status) ? b.status : 'idee', notitie: tekst(b.notitie, 300) }
        return uit
      }, {}),
    },
  }
}

/** Eigen ferrata-graden: {sleutel: rang 0–6}, maximaal 300. */
export function schoonGraden(x) {
  const uit = {}
  if (isObj(x)) for (const [k, v] of Object.entries(x).slice(0, 300)) if (typeof k === 'string' && k.length < 160 && Number.isFinite(v)) uit[k] = Math.min(6, Math.max(0, Math.round(v * 2) / 2))
  return uit
}

export function schoonStaat(s) {
  if (!isObj(s)) return null
  const a = isObj(s.apparaat) ? s.apparaat : {}
  const tochten = {}
  if (isObj(s.tochten)) for (const k of Object.keys(s.tochten).sort()) { const t = schoonTocht(s.tochten[k]); if (t) tochten[t.id] = t }
  const lagen = isObj(a.lagen) ? a.lagen : {}
  return {
    schema: SCHEMA,
    apparaat: {
      ik: tekst(a.ik, 40),
      seenVersion: tekst(a.seenVersion, 20),
      gebied: tekst(a.gebied, 40) || 'rosengarten',
      basis: a.basis === 'osm' ? 'osm' : 'topo',
      lagen: { ferrata: lagen.ferrata !== false, paden: lagen.paden !== false, wmt: !!lagen.wmt, hutten: lagen.hutten !== false, eten: !!lagen.eten, netwerk: !!lagen.netwerk, toppen: !!lagen.toppen, liften: !!lagen.liften, ov: !!lagen.ov, parkeren: !!lagen.parkeren, gletsjers: !!lagen.gletsjers },
      profiel: schoonProfiel(a.profiel),
      netwerkUren: Math.min(10, Math.max(2, getal(a.netwerkUren, 6))),
      actieveTocht: typeof a.actieveTocht === 'string' ? a.actieveTocht : null,
      opties: schoonOpties(a.opties),
      kosten: { lid: a.kosten?.lid !== false, personen: Math.min(8, Math.max(1, Math.round(getal(a.kosten?.personen, 2)))) },
      graden: schoonGraden(a.graden),
      persistent: a.persistent ?? null,
    },
    tochten,
  }
}

export function schoonOpties(x) {
  const o = isObj(x) ? x : {}
  return {
    dagen: Math.min(10, Math.max(2, Math.round(getal(o.dagen, 5)))),
    maxUurPerDag: Math.min(11, Math.max(3, getal(o.maxUurPerDag, 7))),
    maxHmPerDag: Math.min(2500, Math.max(400, getal(o.maxHmPerDag, 1300))),
    maxHoogte: Math.min(4800, Math.max(1500, getal(o.maxHoogte, 3300))),
    vorm: o.vorm === 'lineair' ? 'lineair' : 'lus',
    onbemand: !!o.onbemand,
    van: typeof o.van === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.van) ? o.van : null,
    regio: tekst(o.regio, 40) || 'rosengarten',
  }
}

export const beginStaat = () => schoonStaat({ apparaat: {}, tochten: {} })

export function schoonSync(s) {
  const x = isObj(s) ? s : {}
  const code = typeof x.r === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(x.r) ? x.r : ''
  const url = typeof x.u === 'string' && /^https:\/\/[^\s]+$/.test(x.u) ? x.u.replace(/\/+$/, '') : ''
  return { u: url, r: code, rev: tekst(x.rev, 64) }
}
