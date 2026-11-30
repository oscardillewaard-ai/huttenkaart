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
    onbekendFerrata: !!s.onbekendFerrata,
    wegen: s.wegen !== false,
    ferrataVoorkeur: Math.min(1.2, Math.max(0.4, getal(s.ferrataVoorkeur, STANDAARD_PROFIEL.ferrataVoorkeur))),
    tempo: Math.min(1.6, Math.max(0.6, getal(s.tempo, 1))),
  }
}

const punt = (p) => {
  if (!isObj(p)) return null
  const type = ['hut', 'poi', 'punt'].includes(p.type) ? p.type : 'punt'
  return { type, id: tekst(p.id, 40) || null, naam: tekst(p.naam, 80), lon: getal(p.lon, null), lat: getal(p.lat, null) }
}

export function schoonPlan(p) {
  const s = isObj(p) ? p : {}
  const vias = {}
  if (isObj(s.vias)) {
    for (const [k, v] of Object.entries(s.vias)) {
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
      lagen: { ferrata: lagen.ferrata !== false, paden: lagen.paden !== false, wmt: !!lagen.wmt, hutten: lagen.hutten !== false, netwerk: lagen.netwerk !== false, toppen: !!lagen.toppen, liften: !!lagen.liften, dal: !!lagen.dal, wegen: !!lagen.wegen },
      profiel: schoonProfiel(a.profiel),
      netwerkUren: Math.min(10, Math.max(2, getal(a.netwerkUren, 6))),
      actieveTocht: typeof a.actieveTocht === 'string' ? a.actieveTocht : null,
      opties: isObj(a.opties) ? { dagen: Math.min(8, Math.max(2, Math.round(getal(a.opties.dagen, 4)))), maxUurPerDag: Math.min(11, Math.max(3, getal(a.opties.maxUurPerDag, 7))), maxHoogte: getal(a.opties.maxHoogte, 3300), vorm: a.opties.vorm === 'lineair' ? 'lineair' : 'lus', onbemand: !!a.opties.onbemand } : { dagen: 4, maxUurPerDag: 7, maxHoogte: 3300, vorm: 'lus', onbemand: false },
      graden: schoonGraden(a.graden),
      persistent: a.persistent ?? null,
    },
    tochten,
  }
}

export const beginStaat = () => schoonStaat({ apparaat: {}, tochten: {} })

export function schoonSync(s) {
  const x = isObj(s) ? s : {}
  const code = typeof x.r === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(x.r) ? x.r : ''
  const url = typeof x.u === 'string' && /^https:\/\/[^\s]+$/.test(x.u) ? x.u.replace(/\/+$/, '') : ''
  return { u: url, r: code, rev: tekst(x.rev, 64) }
}
