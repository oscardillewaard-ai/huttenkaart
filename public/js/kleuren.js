// Kleuren voor kaart en grafiek. Eén plek, zodat kaart, legenda en CSS gelijk blijven.
// Ferrata's krijgen warme kleuren (A geel → F donkerpaars) en een dikke lijn met
// witte rand; bergpaden koele kleuren (T1 grijsblauw → T6 bijna zwart) en een dunne lijn.
// De legenda is er altijd bij: kleur alleen is niet genoeg (kleurenblind).

export const FERRATA_KLEUR = ['#f2c94c', '#f2c94c', '#f2994a', '#e5533d', '#b3262d', '#7a1032', '#3b0a2a']
export const FERRATA_ONBEKEND = '#8c7aa8'
export const SAC_KLEUR = [null, '#7f93a6', '#3f7fbf', '#7b4fb3', '#b0307a', '#7a1e2e', '#2b0b12']
export const SAC_ONBEKEND = '#9aa39a'
export const WEG_KLEUR = '#b8b2a4'

export const ferrataKleur = (rang) => (rang == null ? FERRATA_ONBEKEND : FERRATA_KLEUR[Math.round(Math.min(6, Math.max(0, rang)))])
export const sacKleur = (t) => (t ? SAC_KLEUR[t] : SAC_ONBEKEND)

export const EIGENAAR_KLEUR = { ÖAV: '#2f6b4f', DAV: '#2f6b4f', AVS: '#2f6b4f', CAI: '#2f6b4f', SAC: '#2f6b4f', NF: '#4c8a7a', prive: '#c0793a', onbekend: '#6d7580' }

export const HUT_KLEUR = { club: '#24543e', prive: '#c0793a', onbemand: '#7b6a9a', eten: '#d08a1e' }
// Voorstellen naast elkaar op de kaart: goed van elkaar en van de topokaart te onderscheiden, en wit erop leesbaar
// (contrast ≥ 4,5:1 voor het nummer in de kaartjes links). De kleur hoort altijd bij een nummer: nooit kleur alleen.
export const VOORSTEL_KLEUR = ['#b14d22', '#2b5fa3', '#7b4fb3', '#177a63', '#a3324a', '#7a6400']
