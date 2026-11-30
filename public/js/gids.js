// Reisgids als PDF: een printklare pagina (A4) in een nieuw venster; de browser maakt er een PDF van
// ("Opslaan als PDF" in de printdialoog). Geen bibliotheek nodig. Kaarten = topotegels met de route als SVG erover.
import { esc, ferrataPil, graadPillen } from './schermen.js'
import { ferrataLabel, ferrataLabelLang, sacLabel } from './graad.js'
import { ferrataKleur } from './kleuren.js'
import { hmTekst, kmTekst, tijdTekst } from './tijd.js'
import { profielSvg } from './profielgrafiek.js'
import { BRONNEN, GLETSJER_ADVIES } from './seizoen.js'

const TEGEL = 'https://tile.opentopomap.org'
const datumTekst = (iso) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '')
const mx = (lon, z) => ((lon + 180) / 360) * 256 * 2 ** z
const my = (lat, z) => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 256 * 2 ** z }

/** Statische kaart: tegels als <img>, lijnen en punten als SVG. lijnen: [{pts:[[lon,lat]], kleur, dik, streep}] */
export function kaartHtml(lijnen, punten, { b = 700, h = 420 } = {}) {
  const alle = [...lijnen.flatMap((l) => l.pts), ...punten.map((p) => [p.lon, p.lat])]
  if (!alle.length) return ''
  const w0 = Math.min(...alle.map((p) => p[0])); const e0 = Math.max(...alle.map((p) => p[0]))
  const s0 = Math.min(...alle.map((p) => p[1])); const n0 = Math.max(...alle.map((p) => p[1]))
  let z = 15
  while (z > 8 && (mx(e0, z) - mx(w0, z) > b * 0.85 || my(s0, z) - my(n0, z) > h * 0.85)) z--
  const cx = (mx(w0, z) + mx(e0, z)) / 2
  const cy = (my(s0, z) + my(n0, z)) / 2
  const x0 = cx - b / 2
  const y0 = cy - h / 2
  const imgs = []
  for (let tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + b) / 256); tx++) for (let ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + h) / 256); ty++) {
    imgs.push(`<img src="${TEGEL}/${z}/${tx}/${ty}.png" style="position:absolute;left:${(tx * 256 - x0).toFixed(0)}px;top:${(ty * 256 - y0).toFixed(0)}px;width:256px;height:256px" alt="">`)
  }
  const px = (p) => `${(mx(p[0], z) - x0).toFixed(1)},${(my(p[1], z) - y0).toFixed(1)}`
  const svg = `<svg width="${b}" height="${h}" style="position:absolute;left:0;top:0">${lijnen.map((l) => `<polyline points="${l.pts.map(px).join(' ')}" fill="none" stroke="#fff" stroke-width="${(l.dik || 4) + 3}" stroke-linejoin="round" opacity=".85"/><polyline points="${l.pts.map(px).join(' ')}" fill="none" stroke="${l.kleur}" stroke-width="${l.dik || 4}" stroke-linejoin="round" ${l.streep ? `stroke-dasharray="${l.streep}"` : ''}/>`).join('')}
  ${punten.map((p) => { const [x, y] = px([p.lon, p.lat]).split(','); return `<circle cx="${x}" cy="${y}" r="${p.r || 9}" fill="${p.kleur || '#24543e'}" stroke="#fff" stroke-width="2"/><text x="${x}" y="${+y + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">${esc(p.label || '')}</text>` }).join('')}</svg>`
  return `<div class="kaart" style="width:${b}px;height:${h}px">${imgs.join('')}${svg}<div class="attr">© OpenStreetMap-bijdragers, SRTM · OpenTopoMap (CC-BY-SA)</div></div>`
}

const PAKLIJST = {
  basis: ['Bergschoenen (ingelopen)', 'Rugzak 30–40 l met regenhoes', 'Regenjas en -broek', 'Warme laag (fleece/donsjas), muts en handschoenen', 'Zonnebril, zonnebrand, pet', 'Hüttenschlafsack (lakenzak, verplicht in de meeste hutten)', 'Hut-slippers (vaak aanwezig) en kleine toilettas', 'EHBO-set, blarenpleisters, persoonlijke medicijnen', 'Drinken (2 l) en snacks', 'Kaart/GPX op telefoon + powerbank', 'Lidmaatschapskaart (NKBV/Alpenverein) en ID', 'Contant geld (veel hutten: geen pin)'],
  ferrata: ['Klettersteigset (EN 958, niet ouder dan ~10 jaar)', 'Klimgordel', 'Helm', 'Ferrata-handschoenen'],
  gletsjer: GLETSJER_ADVIES.uitrusting,
}

/**
 * @param {object} t  {naam, plan, berekend, periode, hutMap, boekRijen, kosten, terug, landen}
 */
export function gidsHtml(t) {
  const b = t.berekend
  const route = b.etappes.filter((e) => e.lijn).map((e, i) => ({ pts: e.lijn.map((q) => [q[0], q[1]]), kleur: i % 2 ? '#c2582a' : '#a3361b', dik: 4 }))
  const hutPunten = b.etappes.filter((e) => e.naar?.hut).map((e, i) => ({ lon: e.naar.lon, lat: e.naar.lat, label: String(i + 1) }))
  const start = b.etappes[0]?.van
  const metFerrata = b.etappes.some((e) => e.stats?.ferrataM > 0) || b.nachten.some((n) => n.extra?.length)
  const landen = [...new Set(['ALLE', ...(t.landen || [])])]
  const dagPagina = (e, i) => {
    if (e.fout) return `<section class="pagina"><h2>Dag ${i + 1}</h2><p>${esc(e.fout)}</p></section>`
    const s = e.stats
    const n = b.nachten[i]
    const hut = e.naar?.hut ? t.hutMap.get(e.naar.id) : null
    const lijnen = [{ pts: e.lijn.map((q) => [q[0], q[1]]), kleur: '#c2582a', dik: 5 }, ...(e.alt?.lijn ? [{ pts: e.alt.lijn, kleur: '#5d665f', dik: 3, streep: '6 6' }] : [])]
    const punten = [{ lon: e.van.lon, lat: e.van.lat, label: 'A', kleur: '#1f6f8b' }, { lon: e.naar.lon, lat: e.naar.lat, label: 'B', kleur: '#24543e' }, ...(e.doorgang || []).map((d) => ({ lon: d.lon, lat: d.lat, label: 'F', kleur: ferrataKleur(d.rang), r: 7 })), ...(e.lunch || []).slice(0, 4).map((l) => ({ lon: l.lon, lat: l.lat, label: 'L', kleur: '#d08a1e', r: 7 }))]
    return `<section class="pagina">
      <h2>Dag ${i + 1}: ${esc(e.van.naam)} → ${esc(e.naar.naam)}</h2>
      <p class="sub">${datumTekst(e.datum)}</p>
      <div class="cijfers"><b>${tijdTekst(s.uren)}</b> · ${kmTekst(s.afstand)} · ↑ ${hmTekst(s.op)} · ↓ ${hmTekst(s.af)} · hoogste punt ${hmTekst(s.hoogste ?? 0)} · ${graadPillen(s)}</div>
      ${kaartHtml(lijnen, punten, { b: 700, h: 360 })}
      ${profielSvg(e.profiel, { b: 700, h: 150 })}
      <table class="t"><tr><th>Wandelen</th><td>${kmTekst(s.wandelM)}, ↑ ${hmTekst(s.wandelOp)} ↓ ${hmTekst(s.wandelAf)}</td></tr>
      ${s.ferrataM ? `<tr><th>Via ferrata</th><td>${kmTekst(s.ferrataM)}, ~${tijdTekst(s.ferrataUren)} (schatting)</td></tr>` : ''}
      <tr><th>Zwaarste graad</th><td>${s.maxFerrata != null ? ferrataLabelLang(s.maxFerrata) : 'geen ferrata'}${s.maxSac ? `, pad ${sacLabel(s.maxSac)}` : ''}</td></tr></table>
      ${(e.doorgang || []).length ? `<h3>Via ferrata's: doorgang (met volle rugzak)</h3><ul>${e.doorgang.map((d) => `<li>${ferrataPil(d.rang)} <b>${esc(d.ferrata?.naam || d.naam || 'via ferrata')}</b>: ${ferrataLabelLang(d.rang)} op deze route (OSM: ${esc(d.ferrata?.origineel?.join(', ') || 'geen')}), ${d.ferrata?.lengte ? kmTekst(d.ferrata.lengte) : '?'}${d.ferrata?.hm ? `, ${hmTekst(d.ferrata.hm)} hoogteverschil` : ''}${d.tijd ? `, ~${tijdTekst(d.tijd)}` : ''}. ${d.wandelAlternatief ? `Wandelalternatief: ${d.wandelAlternatief.uren >= 0 ? '+' : '−'}${tijdTekst(Math.abs(d.wandelAlternatief.uren))}.` : 'Geen wandelalternatief gevonden.'}</li>`).join('')}</ul>` : ''}
      ${n?.extra?.length ? `<h3>Via ferrata's: extra (vanuit ${esc(e.naar.naam)}, zonder bagage)</h3><ul>${n.extra.map((d) => `<li>${ferrataPil(d.rang)} <b>${esc(d.naam)}</b>: dagtocht ${tijdTekst(d.uren)}, ↑ ${hmTekst(d.op)}, ferrata ${kmTekst(d.ferrataM)}</li>`).join('')}</ul>` : ''}
      <h3>Lunch onderweg</h3>${e.lunch?.length ? `<ul>${e.lunch.map((l) => `<li>${esc(l.naam)} (km ${l.km.toFixed(1).replace('.', ',')}${l.omweg ? `, +${l.omweg} min` : ''})</li>`).join('')}</ul>` : '<p>Geen lunchplek binnen 10 minuten: neem eten mee.</p>'}
      ${e.lift ? `<p><b>Liftoptie:</b> ${e.lift.liften.map((l) => esc(l.lift?.naam || 'lift')).join(' + ')} scheelt ${tijdTekst(e.lift.scheeltUren)} en ${hmTekst(Math.max(0, e.lift.scheeltOp))} stijgen. Zomerbedrijf en prijs: zie de website van de lift.</p>` : ''}
      ${e.toppen?.length ? `<p><b>Top onderweg (optioneel):</b> ${e.toppen.map((x) => `${esc(x.naam)} ${x.hoogte ? hmTekst(x.hoogte) : ''} (+${tijdTekst(x.rondUren)})`).join(', ')}</p>` : ''}
      ${e.sneeuw && e.sneeuw.niveau !== 'laag' ? `<p class="let"><b>Sneeuw (schatting):</b> ${esc(e.sneeuw.uitleg)}</p>` : ''}
      ${s.gletsjerM > 25 ? `<p class="let"><b>${GLETSJER_ADVIES.kop}.</b> ${GLETSJER_ADVIES.tekst}</p>` : ''}
      ${hut ? `<h3>Overnachting: ${esc(hut.naam)}</h3><p>${hut.hoogte ? hmTekst(hut.hoogte) : ''}${hut.beheer ? ` · ${esc(hut.beheer)}` : ''}${hut.capaciteit ? ` · ${hut.capaciteit} slaapplaatsen` : ''}${hut.contact?.tel ? ` · tel ${esc(hut.contact.tel)}` : ''}${hut.contact?.web ? ` · ${esc(hut.contact.web)}` : ''}${hut.seizoen ? ` · seizoen ${esc(hut.seizoen)}` : ''}</p>${n?.toppen?.length ? `<p><b>Toppen vanuit de hut:</b> ${n.toppen.map((x) => `${esc(x.naam)} (${tijdTekst(x.rondUren)} h/t)`).join(', ')}</p>` : ''}` : ''}
    </section>`
  }
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>${esc(t.naam)} – reisgids</title><style>
    @page { size: A4; margin: 14mm; }
    body { font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #1f2420; font-size: 11pt; line-height: 1.4; margin: 0; }
    .pagina { page-break-after: always; padding: 6mm 0; }
    h1 { font-size: 26pt; margin: 0 0 4mm; color: #24543e; } h2 { font-size: 16pt; margin: 0 0 2mm; color: #24543e; } h3 { font-size: 12pt; margin: 4mm 0 1mm; }
    .sub { color: #5d665f; margin: 0 0 3mm; } .cijfers { margin: 2mm 0; }
    .kaart { position: relative; overflow: hidden; border-radius: 6px; margin: 3mm 0; background: #e8e6df; }
    .kaart .attr { position: absolute; right: 4px; bottom: 2px; font-size: 7pt; background: rgba(255,255,255,.8); padding: 0 3px; }
    .profiel { width: 700px; height: auto; } .profiel .vlak { fill: #dbe9df; } .profiel .lijn { fill: none; stroke: #2f6b4f; stroke-width: 1.6; } .profiel .lijn--ferrata { stroke-width: 2.6; } .profiel .raster { stroke: #ece8df; } .profiel .as { font-size: 9px; fill: #7a827b; } .profiel .cursor { display: none; }
    .pil { display: inline-block; padding: 0 6px; border-radius: 8px; font-size: 8.5pt; font-weight: 700; color: #fff; background: #888; } .pil--t { background: #eef1f4; color: #3b4652; } .pil--rood { background: #fbe3e3; color: #8a1c22; } .pil--warn { background: #fdf0d5; color: #7a5600; } .pil--zacht { background: #f1efe9; color: #5d665f; } .pil--f { background: color-mix(in srgb, var(--k) 22%, #fff); border: 1px solid var(--k); color: #2a1d12; }
    table.t { border-collapse: collapse; width: 100%; font-size: 10pt; } table.t th, table.t td { text-align: left; border-bottom: 1px solid #e2ddd2; padding: 3px 5px; vertical-align: top; }
    .let { background: #fdf0d5; padding: 2mm 3mm; border-radius: 4px; }
    .noprint { position: fixed; top: 8px; right: 8px; } @media print { .noprint { display: none; } }
    .noprint button { font: inherit; padding: 8px 14px; border-radius: 8px; border: 0; background: #24543e; color: #fff; cursor: pointer; }
  </style></head><body>
  <div class="noprint"><button onclick="print()">Opslaan als PDF / afdrukken</button></div>
  <section class="pagina">
    <h1>${esc(t.naam)}</h1>
    <p class="sub">${t.periode?.van ? `${datumTekst(t.periode.van)} · ` : ''}${b.totaal.dagen} dagen · ${t.plan.eind && t.plan.start && t.plan.eind.id === t.plan.start.id ? 'lus' : 'lineair'}</p>
    <div class="cijfers"><b>${tijdTekst(b.totaal.uren)}</b> lopen · ${kmTekst(b.totaal.afstand)} · ↑ ${hmTekst(b.totaal.op)} · ↓ ${hmTekst(b.totaal.af)} · hoogste punt ${hmTekst(b.totaal.hoogste ?? 0)} · zwaarste ferrata ${ferrataLabel(b.totaal.maxFerrata)}</div>
    ${kaartHtml(route, [...(start ? [{ lon: start.lon, lat: start.lat, label: 'S', kleur: '#1f6f8b' }] : []), ...hutPunten], { b: 700, h: 520 })}
    <p><b>Start:</b> ${esc(t.plan.start?.naam || '')}${t.plan.eind && t.plan.eind.id !== t.plan.start?.id ? ` · <b>Eind:</b> ${esc(t.plan.eind.naam)}` : ''}</p>
    <ol>${b.etappes.map((e) => `<li>${esc(e.van?.naam)} → ${esc(e.naar?.naam)}${e.stats ? `: ${tijdTekst(e.stats.uren)}, ↑ ${hmTekst(e.stats.op)}` : ''}</li>`).join('')}</ol>
  </section>
  ${b.etappes.map(dagPagina).join('')}
  ${t.terug ? `<section class="pagina"><h2>Terug naar de auto</h2>${t.terug.ov?.length ? `<ul>${t.terug.ov.map((r) => `<li>${r.minuten} min, ${r.overstappen} overstap(pen): ${r.stappen.filter((s) => s.soort !== 'WALK').map((s) => `${esc(s.lijn || s.soort)} ${esc(s.van)} → ${esc(s.naar)}`).join(', ')}</li>`).join('')}</ul><p>Dienstregeling van ${esc(t.terug.datum)}${t.terug.vervangend ? ' (zelfde weekdag; controleer de echte dienstregeling)' : ''}. Bron: Transitous.</p>` : '<p>Geen ov-verbinding opgezocht.</p>'}<p>Taxi-indicatie: ~${t.terug.taxi.km} km, ~€${t.terug.taxi.bedrag} (schatting).</p></section>` : ''}
  <section class="pagina"><h2>Boekingslijst en tijdlijn</h2>
    <table class="t"><tr><th>Nacht</th><th>Hut</th><th>Systeem</th><th>Boeking open</th><th>Advies</th><th>Contact</th></tr>${t.boekRijen.map((r, i) => `<tr><td>${i + 1}<br>${esc(r.nacht || '')}</td><td>${esc(r.hut.naam)}</td><td>${esc(r.info.systeem)}</td><td>${esc(r.boekVanaf || 'onbekend')}</td><td>${esc(r.advies)}</td><td>${esc(r.info.tel || '')}<br>${esc(r.info.links[0]?.url || '')}</td></tr>`).join('')}</table>
    <p class="sub">"Boeking open" komt uit je eigen boekingslijst; het advies is een ervaringsregel.</p>
    <h2 style="margin-top:8mm">Kosten per persoon (schatting)</h2>
    <table class="t">${t.kosten.regels.map((r) => `<tr><td>${esc(r.tekst)}<br><span class="sub">${esc(r.uitleg)}</span></td><td>€ ${r.bedrag}${r.schatting ? ' (schatting)' : ''}</td></tr>`).join('')}<tr><th>Totaal</th><th>€ ${t.kosten.totaal}</th></tr></table>
  </section>
  <section class="pagina"><h2>Veiligheid, sneeuw en gletsjers</h2>
    ${b.totaal.gletsjer ? `<p class="let"><b>${GLETSJER_ADVIES.kop}.</b> ${GLETSJER_ADVIES.tekst}</p><p><b>Voorbereiding:</b> ${GLETSJER_ADVIES.voorbereiding.join('; ')}.</p>` : ''}
    ${b.etappes.filter((e) => e.sneeuw && e.sneeuw.niveau !== 'laag').map((e) => `<p>Dag ${e.nr + 1}: ${esc(e.sneeuw.uitleg)}</p>`).join('') || '<p>Sneeuwrisico laag volgens de schatting. Controleer de actuele situatie.</p>'}
    <h3>Officiële bronnen</h3><ul>${landen.flatMap((l) => BRONNEN[l] || []).map((x) => `<li>${esc(x.naam)}: ${esc(x.url)}</li>`).join('')}</ul>
    <h3>Paklijst</h3><ul>${[...PAKLIJST.basis, ...(metFerrata ? PAKLIJST.ferrata : []), ...(b.totaal.gletsjer ? PAKLIJST.gletsjer : [])].map((x) => `<li>☐ ${esc(x)}</li>`).join('')}</ul>
  </section>
  <section class="pagina"><h2>Bronnen</h2><ul>
    <li>Kaartdata en paden: © OpenStreetMap-bijdragers (ODbL 1.0)</li><li>Hutgegevens aangevuld met Wikidata (CC0)</li><li>Hoogtes: AWS Terrain Tiles (SRTM, EU-DEM e.a.)</li><li>Kaartbeeld: OpenTopoMap (CC-BY-SA)</li><li>Ov: Transitous (open data)</li></ul>
    <p>Tijden: DIN 33466/DAV (4 km/u, 300 hm/u stijgen, 500 hm/u dalen, per deelstuk); ferrata-tempo naar graad is een eigen schatting. Kosten en sneeuwrisico zijn schattingen. Graden uit OpenStreetMap kunnen ontbreken of verouderd zijn.</p>
    <p class="sub">Gemaakt met Huttenkaart.</p></section>
  </body></html>`
}
