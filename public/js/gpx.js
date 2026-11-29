// GPX schrijven: per dag en voor de hele tocht, met hutten en ferrata-ingangen
// als waypoints. Puur: krijgt gewone objecten, geeft tekst terug.

const esc = (s) => String(s ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c])
const pt = (p) => `<trkpt lat="${p[1].toFixed(6)}" lon="${p[0].toFixed(6)}">${p[2] != null ? `<ele>${Math.round(p[2])}</ele>` : ''}</trkpt>`
const wpt = (w) =>
  `<wpt lat="${w.lat.toFixed(6)}" lon="${w.lon.toFixed(6)}">${w.hoogte != null ? `<ele>${Math.round(w.hoogte)}</ele>` : ''}<name>${esc(w.naam)}</name>${w.omschrijving ? `<desc>${esc(w.omschrijving)}</desc>` : ''}<sym>${esc(w.sym || 'Flag, Blue')}</sym></wpt>`

/**
 * @param {object} t
 * @param {string} t.naam
 * @param {{naam:string, lijn:number[][], waypoints:object[]}[]} t.dagen
 * @param {number|null} dag  index van één dag, of null voor de hele tocht
 */
export function maakGpx(t, dag = null) {
  const dagen = dag == null ? t.dagen : [t.dagen[dag]]
  const wp = []
  const seen = new Set()
  for (const d of dagen) {
    for (const w of d.waypoints) {
      const k = `${w.naam}|${w.lat.toFixed(4)}|${w.lon.toFixed(4)}`
      if (seen.has(k)) continue
      seen.add(k)
      wp.push(w)
    }
  }
  const titel = dag == null ? t.naam : `${t.naam}: ${dagen[0].naam}`
  const trk =
    dag == null
      ? `<trk><name>${esc(t.naam)}</name>${dagen.map((d) => `<trkseg><!-- ${esc(d.naam)} -->${d.lijn.map(pt).join('')}</trkseg>`).join('')}</trk>`
      : `<trk><name>${esc(titel)}</name><trkseg>${dagen[0].lijn.map(pt).join('')}</trkseg></trk>`
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Huttenkaart" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${esc(titel)}</name><desc>Gemaakt met Huttenkaart. Kaartdata © OpenStreetMap-bijdragers (ODbL). Hoogtes uit open hoogtetegels: richtwaarden, geen navigatie-instrument.</desc></metadata>
${wp.map(wpt).join('\n')}
${trk}
</gpx>
`
}

export const gpxBestandsnaam = (naam, dag) =>
  `${String(naam).normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'tocht'}${dag == null ? '' : `-dag-${dag + 1}`}.gpx`
