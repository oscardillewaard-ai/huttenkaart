// Hoogteprofiel als SVG-tekst. Ferrata-stukken krijgen de warme kleur; de rest is groen.
import { kmTekst } from './tijd.js'

export function profielSvg(pts, { b = 340, h = 132, kleurFerrata = '#e5533d', label = 'Hoogteprofiel' } = {}) {
  if (!pts || pts.length < 2) return '<p class="leeg">Geen profiel beschikbaar.</p>'
  const m = { l: 40, r: 8, t: 10, b: 20 }
  const w = b - m.l - m.r
  const hh = h - m.t - m.b
  const dMax = pts.at(-1).d || 1
  const hs = pts.map((p) => p.h)
  let lo = Math.floor((Math.min(...hs) - 20) / 50) * 50
  let hi = Math.ceil((Math.max(...hs) + 20) / 50) * 50
  if (hi - lo < 150) hi = lo + 150
  const x = (d) => m.l + (d / dMax) * w
  const y = (e) => m.t + hh - ((e - lo) / (hi - lo)) * hh
  const lijn = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.d).toFixed(1)},${y(p.h).toFixed(1)}`).join('')
  const vlak = `${lijn}L${x(dMax).toFixed(1)},${m.t + hh}L${m.l},${m.t + hh}Z`
  // ferrata-stukken
  const ferr = []
  let begin = null
  pts.forEach((p, i) => {
    if (p.f && begin == null) begin = i
    if ((!p.f || i === pts.length - 1) && begin != null) {
      ferr.push(pts.slice(begin, i + 1).map((q, j) => `${j ? 'L' : 'M'}${x(q.d).toFixed(1)},${y(q.h).toFixed(1)}`).join(''))
      begin = null
    }
  })
  const stap = hi - lo > 1200 ? 500 : hi - lo > 500 ? 250 : 100
  const yTicks = []
  for (let e = Math.ceil(lo / stap) * stap; e <= hi; e += stap) yTicks.push(e)
  const xStap = dMax > 14000 ? 4000 : dMax > 7000 ? 2000 : 1000
  const xTicks = []
  for (let d = 0; d <= dMax; d += xStap) xTicks.push(d)
  return `<svg class="profiel" viewBox="0 0 ${b} ${h}" role="img" aria-label="${label}: ${kmTekst(dMax)}, van ${Math.round(Math.min(...hs))} tot ${Math.round(Math.max(...hs))} m" data-dmax="${dMax}" data-lo="${lo}" data-hi="${hi}">
  ${yTicks.map((e) => `<line class="raster" x1="${m.l}" x2="${b - m.r}" y1="${y(e).toFixed(1)}" y2="${y(e).toFixed(1)}"/><text class="as" x="${m.l - 5}" y="${(y(e) + 3).toFixed(1)}" text-anchor="end">${e}</text>`).join('')}
  ${xTicks.map((d) => `<text class="as" x="${x(d).toFixed(1)}" y="${h - 5}" text-anchor="middle">${d / 1000}</text>`).join('')}
  <path class="vlak" d="${vlak}"/>
  <path class="lijn" d="${lijn}"/>
  ${ferr.map((d) => `<path class="lijn lijn--ferrata" style="stroke:${kleurFerrata}" d="${d}"/>`).join('')}
  <line class="cursor" x1="0" x2="0" y1="${m.t}" y2="${m.t + hh}" hidden/>
  <text class="as" x="${b - m.r}" y="${m.t - 1}" text-anchor="end">km</text>
</svg>`
}

/** Hoogte en afstand onder een aanraking: geeft het profielpunt voor een x-positie (0–1). */
export function punt(pts, fractie) {
  const dMax = pts.at(-1).d
  const d = Math.min(dMax, Math.max(0, fractie * dMax))
  let lo = 0
  let hi = pts.length - 1
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pts[mid].d <= d) lo = mid; else hi = mid }
  const i = Math.abs(pts[lo].d - d) < Math.abs(pts[hi].d - d) ? lo : hi
  const vorig = pts[Math.max(0, i - 2)]
  const volgend = pts[Math.min(pts.length - 1, i + 2)]
  const helling = volgend.d > vorig.d ? ((volgend.h - vorig.h) / (volgend.d - vorig.d)) * 100 : 0
  return { ...pts[i], helling }
}
