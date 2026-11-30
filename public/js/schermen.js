// HTML-bouwstenen voor de panelen. Puur: krijgt gewone objecten, geeft tekst terug (alle invoer ge-escaped).
import { ferrataLabel, ferrataLabelLang, sacLabel } from './graad.js'
import { ferrataKleur, sacKleur } from './kleuren.js'
import { hmTekst, kmTekst, tijdTekst } from './tijd.js'
import { profielSvg } from './profielgrafiek.js'
import { BRONNEN, GLETSJER_ADVIES } from './seizoen.js'
import { TRANSITOUS_BRON } from './terugweg.js'

export const esc = (s) => String(s ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c])
const url = (u) => (/^https?:\/\//i.test(u || '') ? esc(u) : `https://${esc(u)}`)
const link = (u, t) => `<a href="${url(u)}" target="_blank" rel="noopener">${esc(t)}</a>`
const datumTekst = (iso) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' }) : '')
const BRONNAAM = { osm: 'OpenStreetMap', wd: 'Wikidata', dem: 'hoogtemodel', afg: 'afgeleid', rf: 'refuges.info' }
const bronTekst = (b) => (b ? String(b).split(':').map((x) => BRONNAAM[x] || x).join(' via ') : 'onbekend')

export const ferrataPil = (rang, tekst) => `<span class="pil pil--f" style="background:${ferrataKleur(rang)};${rang != null && rang < 2 ? 'color:#3a2a00' : ''}">${esc(tekst ?? ferrataLabel(rang))}</span>`
export const sacPil = (t) => (t ? `<span class="pil pil--t" style="border-color:${sacKleur(t)}">${sacLabel(t)}</span>` : '')

export function cijferRegel(s) {
  if (!s) return ''
  return `<div class="cijfers"><span><b>${tijdTekst(s.uren)}</b></span><span>${kmTekst(s.afstand)}</span><span>↑ <b>${hmTekst(s.op)}</b></span><span>↓ ${hmTekst(s.af)}</span>${s.hoogste != null ? `<span>top ${hmTekst(s.hoogste)}</span>` : ''}</div>`
}

export function graadPillen(s) {
  const p = []
  if (s.maxFerrata != null) p.push(ferrataPil(s.maxFerrata))
  if (s.ferrataOnbekend) p.push(ferrataPil(null, 'ferrata: graad onbekend'))
  if (s.maxSac) p.push(sacPil(s.maxSac))
  if (s.gletsjerM > 25) p.push('<span class="pil pil--rood">gletsjer</span>')
  if (s.gezekerdM > 30) p.push(`<span class="pil pil--zacht" title="${esc((s.gezekerd || []).join(', '))}">gezekerd ${Math.round(s.gezekerdM)} m</span>`)
  if (s.ladders) p.push(`<span class="pil pil--warn">${s.ladders} ladder${s.ladders > 1 ? 's' : ''}</span>`)
  if (s.liften?.length) p.push(`<span class="pil pil--zacht">${s.liften.length} lift</span>`)
  return p.join(' ')
}

// ---------------- Plannen ----------------
const keuze = (naam, waarde, opties) => `<div class="keuze" role="radiogroup">${opties.map(([w, t]) => `<label><input type="radio" name="${naam}" value="${w}" ${String(w) === String(waarde) ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>`

export function planFormulier({ opties, profiel, regios, start, bezig }) {
  const type = profiel.modus
  return `<form id="plan-form" autocomplete="off">
  <h2>Maak een tocht</h2>
  <p class="klein">Zoals Mountain Beat: elke nacht een andere hut, je begint bij een parkeerplaats, ov-halte of lift. Kies een regio of klik op de kaart voor een eigen startpunt.</p>
  <label class="veld"><span>Regio</span><select name="regio">${regios.map((r) => `<option value="${esc(r.id)}" ${r.id === opties.regio && !start ? 'selected' : ''}>${esc(r.naam)}</option>`).join('')}${start ? `<option value="_start" selected>Startpunt: ${esc(start.naam)}</option>` : ''}</select></label>
  ${start ? `<p class="klein">Startpunt gekozen op de kaart. <button type="button" class="knop knop--klein knop--ghost" data-actie="start-wis">wissen</button></p>` : ''}
  <div class="raster2">
    <label class="veld"><span>Eerste dag</span><input type="date" name="van" value="${esc(opties.van || '')}"></label>
    <label class="veld"><span>Aantal dagen</span><input type="number" name="dagen" min="2" max="10" value="${opties.dagen}"></label>
    <label class="veld"><span>Max. uren per dag</span><input type="number" name="maxUurPerDag" min="3" max="11" step="0.5" value="${opties.maxUurPerDag}"></label>
    <label class="veld"><span>Max. hoogtemeters ↑ per dag</span><input type="number" name="maxHmPerDag" min="400" max="2500" step="50" value="${opties.maxHmPerDag}"></label>
  </div>
  <div class="veld"><span>Type</span>${keuze('modus', type, [['wandel', 'Wandelen'], ['combi', 'Combinatie'], ['ferrata', 'Via ferrata']])}</div>
  <div class="raster2">
    <label class="veld"><span>Max. ferrata-graad</span><select name="maxFerrata" ${type === 'wandel' ? 'disabled' : ''}>${[[1, 'A'], [2, 'B'], [2.5, 'B/C'], [3, 'C'], [3.5, 'C/D'], [4, 'D'], [5, 'E'], [6, 'F']].map(([v, t]) => `<option value="${v}" ${profiel.maxFerrata === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="veld"><span>Max. SAC-graad paden</span><select name="maxSac">${[1, 2, 3, 4, 5, 6].map((t) => `<option value="${t}" ${profiel.maxSac === t ? 'selected' : ''}>T${t}</option>`).join('')}</select></label>
    <label class="veld"><span>Max. hoogte (m)</span><input type="number" name="maxHoogte" min="1500" max="4800" step="50" value="${opties.maxHoogte}"></label>
    <div class="veld"><span>Vorm</span>${keuze('vorm', opties.vorm, [['lus', 'Lus'], ['lineair', 'Lineair']])}</div>
  </div>
  <label class="vink"><input type="checkbox" name="liften" ${profiel.liften ? 'checked' : ''}> Liften toegestaan (zomerbedrijf zelf checken)</label>
  <label class="vink"><input type="checkbox" name="gletsjer" ${profiel.gletsjer ? 'checked' : ''}> Gletsjers toegestaan (ervaring en uitrusting nodig)</label>
  <details class="uitklap"><summary>Meer instellingen</summary>
    <label class="veld"><span>Ferrata-stuk zonder graad in OpenStreetMap</span><select name="onbekendFerrata">
      <option value="nee" ${profiel.onbekendFerrata === 'nee' ? 'selected' : ''}>Niet gebruiken (streng)</option>
      <option value="afgeleid" ${profiel.onbekendFerrata === 'afgeleid' ? 'selected' : ''}>Als de rest van die ferrata binnen mijn graad valt</option>
      <option value="ja" ${profiel.onbekendFerrata === 'ja' ? 'selected' : ''}>Altijd (met waarschuwing)</option></select></label>
    <label class="vink"><input type="checkbox" name="gezekerd" ${profiel.gezekerd !== false ? 'checked' : ''}> Gezekerde passages (graad 0: kabel als leuning, geen klettersteigset) toestaan</label>
    <label class="vink"><input type="checkbox" name="onbemand" ${opties.onbemand ? 'checked' : ''}> Ook onbemande hutten en bivaks</label>
    <label class="veld"><span>Tempo (1 = DIN/DAV-norm)</span><input type="number" name="tempo" min="0.6" max="1.6" step="0.05" value="${profiel.tempo}"></label>
  </details>
  <button class="knop knop--groot" type="submit" ${bezig ? 'disabled' : ''}>${bezig ? 'Bezig met zoeken…' : 'Maak tochten'}</button>
</form>`
}

export function voorstellenHtml(r) {
  if (!r) return ''
  if (r.fout) return `<div class="gevaar">${esc(r.fout)}</div>`
  const kop = `<div class="sectie-kop">${r.tochten.length} voorstel${r.tochten.length === 1 ? '' : 'len'} · ${r.onderzocht.toLocaleString('nl-NL')} reeksen bekeken${r.afgekapt ? ' (zoeken afgekapt)' : ''}</div>`
  if (!r.tochten.length) return `${kop}<div class="waarschuwing">${esc(r.opmerking || 'Geen tocht gevonden.')}</div>${startsHtml(r.starts)}`
  return kop + r.tochten.map((t, i) => `<div class="blok">
    <div class="rij rij--tussen"><b>${esc(t.plan.start?.naam || 'Start')} · ${t.vorm === 'lus' ? 'lus' : 'lineair'}</b><span class="score" title="score">${t.score}</span></div>
    <div class="klein">${t.hutNamen.map(esc).join(' → ')}</div>
    ${cijferRegel(t.totaal)}
    <div class="badges">${graadPillen(t.totaal)} ${t.etappes.filter((e) => e.stats.ferrata).length ? `<span class="pil pil--zacht">${t.etappes.filter((e) => e.stats.ferrata && e.stats.ferrataM >= 120).length} ferrata-dag(en)</span>` : ''}</div>
    <ul class="redenen">${t.redenen.map((x) => `<li class="${x.goed ? '' : 'minder'}">${esc(x.tekst)}</li>`).join('')}</ul>
    <div class="rij" style="margin-top:8px"><button class="knop knop--klein" data-actie="voorstel" data-i="${i}">Bekijk en plan</button></div>
  </div>`).join('') + startsHtml(r.starts)
}

export function startsHtml(starts) {
  if (!starts?.length) return ''
  return `<div class="sectie-kop">Beste startpunten</div><div class="blok"><table class="tabel"><tr><th>Startpunt</th><th>Waarom</th><th class="getal">Naar hut</th></tr>${starts.map((s) => `<tr><td>${esc(s.naam || (s.bij ? `${s.soort === 'ov' ? 'Halte' : 'Parkeerplaats'} bij ${s.bij}` : s.soort))}</td><td class="klein">${esc((s.redenen || []).join(', '))}</td><td class="getal">${s.uurNaarHut ? tijdTekst(s.uurNaarHut) : ''}</td></tr>`).join('')}</table><p class="klein">Looptijd naar de dichtstbijzijnde passende hut; parkeren/ov uit OpenStreetMap (capaciteit en kosten waar bekend).</p></div>`
}

// ---------------- Tocht: dagplanning ----------------
export function tochtHtml({ naam, berekend, plan, opgeslagen, periode, actief, vorm, terug }) {
  if (!plan) return '<p class="leeg">Nog geen tocht. Maak er een onder "Plannen", of open een opgeslagen tocht.</p>'
  if (!berekend) return '<p class="leeg">Tocht uitrekenen…</p>'
  const t = berekend.totaal
  const dagen = berekend.etappes.map((e, i) => {
    const n = berekend.nachten[i]
    const s = e.stats
    const fer = (e.doorgang || []).map((d) => `${ferrataPil(d.rang, `${d.label} doorgang`)} <span class="klein">${esc(d.ferrata?.naam || d.naam || 'via ferrata')}</span>`).join(' ')
    const blok = `<div class="blok blok--klik dag ${actief === i ? 'blok--actief' : ''}" data-actie="etappe" data-i="${i}">
      <div class="dag__kop"><span class="dag__nr">Dag ${i + 1}</span><span class="dag__titel">${esc(e.van?.naam || '?')} → ${esc(e.naar?.naam || '?')}</span></div>
      ${e.datum ? `<div class="dag__datum">${datumTekst(e.datum)}</div>` : ''}
      ${e.fout ? `<div class="gevaar">${esc(e.fout)}</div>` : `${cijferRegel(s)}
      <div class="badges">${graadPillen(s)}</div>
      ${fer ? `<div class="mini">${fer}</div>` : ''}
      ${e.lunch?.length ? `<div class="mini">🍴 Lunch: <b>${e.lunch.slice(0, 2).map((l) => esc(l.naam)).join(', ')}</b>${e.lunch.length > 2 ? ` +${e.lunch.length - 2}` : ''}</div>` : '<div class="mini">🍴 Geen lunchplek onderweg gevonden: neem eten mee.</div>'}
      ${e.advies ? `<div class="mini"><span class="pil pil--warn">omweg</span> met ${esc(e.advies.tekst)}: ${tijdTekst(e.advies.uren)}</div>` : ''}
      ${e.lift ? `<div class="mini">🚡 Met lift: ${tijdTekst(e.lift.scheeltUren)} en ${hmTekst(Math.max(0, e.lift.scheeltOp))} ↑ minder</div>` : ''}
      ${e.sneeuw && e.sneeuw.niveau !== 'laag' ? `<div class="mini"><span class="pil ${e.sneeuw.niveau === 'hoog' ? 'pil--rood' : 'pil--warn'}">sneeuw: ${e.sneeuw.niveau} (schatting)</span></div>` : ''}`}
    </div>`
    const nacht = n && !n.fout ? `<div class="nacht" data-actie="hut" data-id="${esc(n.hutId)}">🛏 <span>Nacht ${i + 1}: <b>${esc(e.naar?.naam)}</b>${n.open === false ? ' <span class="pil pil--rood">dicht volgens OSM</span>' : n.open == null && n.datum ? ' <span class="pil pil--warn">seizoen onbekend</span>' : ''}${n.extra?.length ? ` · ${n.extra.length} ferrata-extra` : ''}${n.toppen?.length ? ` · ${n.toppen.length} top` : ''}</span></div>` : ''
    return blok + nacht
  }).join('')
  return `<div class="rij rij--tussen"><input id="tocht-naam" value="${esc(naam)}" aria-label="Naam van de tocht" style="font-weight:700;font-size:1.05rem;border-color:transparent;background:transparent;padding-left:0"></div>
  <div class="klein">${vorm === 'lineair' ? 'Lineair' : 'Lus'}${periode?.van ? ` · vanaf ${datumTekst(periode.van)}` : ''}${opgeslagen ? ' · opgeslagen' : ' · nog niet opgeslagen'}</div>
  <div class="blok" style="margin-top:8px">${cijferRegel(t)}<div class="badges">${graadPillen({ ...t, maxSac: Math.max(...berekend.etappes.map((e) => e.stats?.maxSac || 0)) })}${t.gletsjer ? ' <span class="pil pil--rood">gletsjer</span>' : ''}</div></div>
  <div class="rij">
    ${opgeslagen ? '' : '<button class="knop knop--klein" data-actie="bewaar">Opslaan</button>'}
    <button class="knop knop--klein knop--rand" data-actie="boekingen">Boekingslijst</button>
    <button class="knop knop--klein knop--rand" data-actie="kosten">Kosten</button>
    <button class="knop knop--klein knop--rand" data-actie="gpx">GPX</button>
    <button class="knop knop--klein knop--rand" data-actie="gids">PDF-gids</button>
  </div>
  <div class="sectie-kop">Startpunt</div>
  ${startBlok(plan.start, berekend)}
  <div class="sectie-kop">Dagplanning</div>
  ${dagen}
  ${vorm === 'lineair' ? `<div class="sectie-kop">Terug naar de auto</div>${terugHtml(terug, plan)}` : ''}
  ${veiligheidHtml(berekend)}`
}

function startBlok(start, b) {
  if (!start) return '<p class="leeg">Geen startpunt.</p>'
  const e = b.etappes[0]
  return `<div class="blok blok--klik" data-actie="start"><b>${esc(start.naam)}</b> <span class="pil pil--zacht">${esc(start.soort === 'ov' ? 'ov-halte' : start.soort === 'lift' ? 'dalstation' : start.soort === 'parkeer' ? 'parkeren' : 'punt')}</span>${e?.stats ? `<div class="mini">Naar de eerste hut: <b>${tijdTekst(e.stats.uren)}</b>, ↑ ${hmTekst(e.stats.op)}</div>` : ''}</div>`
}

export function terugHtml(terug, plan) {
  if (!terug) return `<div class="blok"><p class="klein">Van ${esc(plan.eind?.naam || 'het eindpunt')} terug naar ${esc(plan.start?.naam || 'de start')}.</p><button class="knop knop--klein" data-actie="terugweg">Zoek ov-verbinding (Transitous)</button></div>`
  if (terug.bezig) return '<div class="blok"><p class="leeg">Ov-verbinding zoeken…</p></div>'
  const ov = terug.ov?.length
    ? terug.ov.map((r) => `<li><b>${r.minuten} min</b>, ${r.overstappen} overstap${r.overstappen === 1 ? '' : 'pen'}: ${r.stappen.filter((s) => s.soort !== 'WALK').map((s) => `${esc(s.soort === 'BUS' ? 'bus' : s.soort === 'RAIL' || s.soort === 'REGIONAL_RAIL' ? 'trein' : s.soort.toLowerCase())} ${esc(s.lijn || '')} (${esc(s.van)} → ${esc(s.naar)})`).join(', ')}</li>`).join('')
    : ''
  return `<div class="blok">
    ${terug.fout ? `<div class="waarschuwing">Ov-planner: ${esc(terug.fout)}</div>` : ''}
    ${ov ? `<p class="klein">Dienstregeling van ${esc(terug.datum)}${terug.vervangend ? ' (zelfde weekdag: de ov-planner kent alleen de komende ~12 dagen, de zomerdienst kan afwijken)' : ''}, vertrek vanaf 14:00:</p><ul class="klein">${ov}</ul>` : terug.ov ? '<p class="klein">Geen ov-verbinding gevonden.</p>' : ''}
    ${terug.lopen ? `<p class="klein">🚶 ${esc(terug.lopen)}</p>` : ''}
    <p class="klein">🚕 Taxi-indicatie: ~${terug.taxi.km} km, ~${terug.taxi.minuten} min, ~€${terug.taxi.bedrag} per rit (schatting).</p>
    ${terug.lift ? `<p class="klein">🚡 ${esc(terug.lift)}</p>` : ''}
    <p class="bron">ov: <a href="${TRANSITOUS_BRON}" target="_blank" rel="noopener">Transitous</a> (open data)</p>
  </div>`
}

function veiligheidHtml(b) {
  const landen = new Set(['ALLE'])
  for (const e of b.etappes) if (e.naar?.hut) landen.add(b._landen?.[e.naar.id] || 'ALLE')
  const sneeuw = b.etappes.filter((e) => e.sneeuw && e.sneeuw.niveau !== 'laag')
  return `<div class="sectie-kop">Veiligheid, sneeuw en gletsjers</div><div class="blok">
    ${b.totaal.gletsjer ? `<div class="gevaar"><b>${GLETSJER_ADVIES.kop}.</b> ${GLETSJER_ADVIES.tekst}<br><b>Uitrusting:</b> ${GLETSJER_ADVIES.uitrusting.join(', ')}.<br><b>Voorbereiding:</b> ${GLETSJER_ADVIES.voorbereiding.join('; ')}.</div>` : ''}
    ${sneeuw.length ? `<div class="waarschuwing">${sneeuw.map((e) => `Dag ${e.nr + 1}: ${esc(e.sneeuw.uitleg)}`).join('<br>')}</div>` : '<p class="klein">Sneeuwrisico laag volgens de schatting (hoogte en maand). Controleer altijd de actuele situatie.</p>'}
    <p class="klein">Officiële bronnen: ${[...new Set(Object.values(BRONNEN).flat().map((x) => x.url))].length ? Object.entries(BRONNEN).filter(([k]) => b._landen ? Object.values(b._landen).includes(k) || k === 'ALLE' : true).flatMap(([, l]) => l).map((x) => link(x.url, x.naam)).join(' · ') : ''}</p>
  </div>`
}

// ---------------- Details rechts ----------------
export function etappeHtml(e, i) {
  if (e.fout) return `<div class="gevaar">${esc(e.fout)}</div>`
  const s = e.stats
  return `<div class="klein">Dag ${i + 1}${e.datum ? ` · ${datumTekst(e.datum)}` : ''}</div>
  ${cijferRegel(s)}
  <div class="badges">${graadPillen(s)}</div>
  ${profielSvg(e.profiel, { b: 380, h: 140 })}
  <dl class="feiten">
    <dt>Wandelen</dt><dd>${kmTekst(s.wandelM)} · ↑ ${hmTekst(s.wandelOp)} ↓ ${hmTekst(s.wandelAf)}</dd>
    ${s.ferrataM ? `<dt>Via ferrata</dt><dd>${kmTekst(s.ferrataM)} · ${tijdTekst(s.ferrataUren)} (schatting)</dd>` : ''}
    <dt>Tijd</dt><dd>${tijdTekst(s.uren)} (DIN 33466/DAV per deelstuk; ferrata-tempo naar graad is een schatting)</dd>
    <dt>Hoogste punt</dt><dd>${s.hoogste != null ? hmTekst(s.hoogste) : 'onbekend'}</dd>
    <dt>Zwaarste graad</dt><dd>${s.maxFerrata != null ? ferrataLabelLang(s.maxFerrata) : 'geen ferrata'}${s.maxSac ? `, pad ${sacLabel(s.maxSac)}` : ''}</dd>
  </dl>
  ${(e.doorgang || []).length ? `<div class="sectie-kop">Via ferrata's (doorgang, met volle rugzak)</div>${e.doorgang.map((d) => ferrataKort(d, 'doorgang')).join('')}` : ''}
  ${e.advies ? `<div class="waarschuwing">Met <b>${esc(e.advies.tekst)}</b> kan deze etappe in ${tijdTekst(e.advies.uren)} en ${kmTekst(e.advies.afstand)} (nu ${tijdTekst(e.advies.nu)}): met jouw graden loopt de route om. Pas je graden aan als je dat aandurft.</div>` : ''}
  ${e.alt ? `<div class="sectie-kop">Wandelalternatief</div><div class="blok"><p class="klein">${e.alt.soort === 'ferrata' ? 'Zonder ferrata' : 'Een graad lichter'}: ${tijdTekst(e.alt.stats.uren)}, ↑ ${hmTekst(e.alt.stats.op)} (${e.alt.verschil.uren >= 0 ? '+' : '−'}${tijdTekst(Math.abs(e.alt.verschil.uren))}). Gestippeld op de kaart.</p><button class="knop knop--klein knop--rand" data-actie="alt-gebruik" data-i="${i}">Gebruik wandelvariant</button></div>` : ''}
  <div class="sectie-kop">Lunch onderweg</div>
  ${e.lunch?.length ? `<div class="blok"><table class="tabel">${e.lunch.map((l) => `<tr><td>${l.soort === 'hut' ? '🛖' : '🍴'} ${esc(l.naam)}${l.opening ? `<div class="klein">${esc(l.opening)}</div>` : ''}</td><td class="getal">km ${l.km.toFixed(1).replace('.', ',')}</td><td class="getal">${l.omweg ? `+${l.omweg} min` : 'aan de route'}</td></tr>`).join('')}</table><p class="bron">OpenStreetMap; openingstijden vaak onvolledig</p></div>` : '<p class="klein">Geen hut of alm binnen 10 minuten van de route gevonden.</p>'}
  ${e.lift ? `<div class="sectie-kop">Liftoptie</div><div class="blok"><p class="klein">Met ${e.lift.liften.map((l) => esc(l.lift?.naam || 'lift')).join(' + ')}: <b>${tijdTekst(e.lift.stats.uren)}</b> in plaats van ${tijdTekst(s.uren)}, ↑ ${hmTekst(e.lift.stats.op)} in plaats van ${hmTekst(s.op)}. Gestippeld blauw op de kaart.</p><p class="klein">Of de lift in de zomer rijdt en wat hij kost, staat zelden in open data: kijk op de website van de lift.</p></div>` : ''}
  ${e.toppen?.length ? `<div class="sectie-kop">Top onderweg (optioneel)</div>${e.toppen.map((t) => `<div class="blok blok--klik" data-actie="top" data-lon="${t.lon}" data-lat="${t.lat}"><b>▲ ${esc(t.naam)}</b> ${t.hoogte ? hmTekst(t.hoogte) : ''}<div class="mini">omweg ~${tijdTekst(t.rondUren)} heen en terug, ↑ ${hmTekst(t.op)}${t.maxSac ? `, ${sacLabel(t.maxSac)}` : ''}${t.ferrata ? `, via ferrata ${ferrataLabel(t.maxFerrata)}` : ''}</div></div>`).join('')}` : ''}
  ${e.sneeuw ? `<div class="sectie-kop">Sneeuw (schatting)</div><p class="klein">${esc(e.sneeuw.uitleg)}</p>` : ''}
  ${s.gletsjerM > 25 ? `<div class="gevaar"><b>${GLETSJER_ADVIES.kop}</b>: ${hmTekst(s.gletsjerM)} over gletsjer.</div>` : ''}`
}

export function ferrataKort(d, soort) {
  const f = d.ferrata || {}
  const origineel = f.origineel?.length ? f.origineel.join(', ') : 'geen'
  return `<div class="blok blok--klik" data-actie="ferrata" data-fid="${d.fid ?? f.i ?? -1}">
    <div class="rij rij--tussen"><b>${esc(f.naam || d.naam || 'Via ferrata (naamloos)')}</b>${ferrataPil(d.rang ?? f.rang)}</div>
    <div class="mini"><span class="pil ${soort === 'doorgang' ? 'pil--warn' : 'pil--goed'}">${soort === 'doorgang' ? 'doorgang' : 'extra'}</span> ${soort === 'doorgang' ? 'nodig om verder te komen, met volle rugzak' : 'dagtocht vanuit de hut, zonder bagage'}${d.wandelAlternatief ? ` · wandelalternatief ${d.wandelAlternatief.uren >= 0 ? '+' : '−'}${tijdTekst(Math.abs(d.wandelAlternatief.uren))}` : soort === 'doorgang' ? ' · geen wandelalternatief gevonden' : ''}</div>
    <div class="mini">Graad: <b>${ferrataLabelLang(d.rang ?? f.rang)}</b> op deze route · OSM-origineel: ${esc(origineel)}${f.lengte ? ` · ${kmTekst(f.lengte)}` : ''}${f.hm ? ` · ${hmTekst(f.hm)} hoogteverschil` : ''}${d.tijd ? ` · ~${tijdTekst(d.tijd)}` : d.uren ? ` · dagtocht ${tijdTekst(d.uren)}` : ''}</div>
  </div>`
}

export function nachtExtraHtml(n) {
  if (!n) return ''
  return `${n.extra?.length ? `<div class="sectie-kop">Ferrata-extra vanuit de hut</div>${n.extra.map((d) => ferrataKort({ ...d, rang: d.rang, ferrata: d.ferrata }, 'extra')).join('')}` : ''}
  ${n.toppen?.length ? `<div class="sectie-kop">Toppen vanuit de hut</div>${n.toppen.map((t) => `<div class="blok blok--klik" data-actie="top" data-lon="${t.lon}" data-lat="${t.lat}"><b>▲ ${esc(t.naam)}</b> ${t.hoogte ? hmTekst(t.hoogte) : ''}<div class="mini">${tijdTekst(t.rondUren)} heen en terug, ↑ ${hmTekst(t.op)}${t.maxSac ? `, ${sacLabel(t.maxSac)}` : ''}${t.ferrata ? `, via ferrata ${ferrataLabel(t.maxFerrata)}` : ''}</div></div>`).join('')}` : ''}`
}

export function hutHtml(h, { boek, nacht, inTocht }) {
  const b = h.bron || {}
  const rij = (k, v, bron) => `<dt>${k}</dt><dd>${v}${bron ? ` <span class="bron">${bronTekst(bron)}</span>` : ''}</dd>`
  const club = h.club && !['anders'].includes(h.club) ? h.club : null
  return `<div class="klein">${h.bemand ? 'Bemande hut' : 'Onbemande hut / bivak'}${h.land ? ` · ${h.land}` : ''}</div>
  <dl class="feiten">
    ${rij('Hoogte', h.hoogte != null ? hmTekst(h.hoogte) : 'onbekend', b.hoogte)}
    ${rij('Eigenaar', h.beheer ? `${esc(h.beheer)}${club ? ` (${club})` : ''}` : club || 'onbekend', b.beheer || b.club)}
    ${rij('Slaapplaatsen', h.capaciteit ?? 'onbekend', b.capaciteit)}
    ${rij('Seizoen', h.seizoen ? esc(h.seizoen) : 'onbekend: controleer bij de hut', b.seizoen)}
    ${h.winterraum != null ? rij('Winterraum', h.winterraum === false ? 'nee' : h.winterraum === true ? 'ja' : `${h.winterraum} plaatsen`, 'osm') : ''}
    ${rij('Ledenkorting', `${esc(h.gegenrecht?.waarde || 'onbekend')}<div class="klein">${esc(h.gegenrecht?.uitleg || '')}</div>`, 'afg')}
  </dl>
  ${nacht?.datum ? `<p>${nacht.open === false ? '<span class="pil pil--rood">Volgens OSM dicht op deze datum</span>' : nacht.open ? '<span class="pil pil--goed">Open volgens OSM</span>' : '<span class="pil pil--warn">Seizoen onbekend: controleer</span>'} <span class="klein">${datumTekst(nacht.datum)}</span></p>` : ''}
  <div class="sectie-kop">Boeken</div>
  ${boekHtml(boek)}
  ${nachtExtraHtml(nacht)}
  <div class="rij" style="margin-top:10px">${inTocht ? '<button class="knop knop--klein knop--rand" data-actie="hut-uit">Uit de tocht halen</button>' : '<button class="knop knop--klein knop--rand" data-actie="hut-in">Toevoegen aan tocht</button>'}<a class="knop knop--klein knop--ghost" target="_blank" rel="noopener" href="https://www.openstreetmap.org/${{ n: 'node', w: 'way', r: 'relation' }[h.id[0]] || 'node'}/${esc(h.id.slice(1))}">OSM</a></div>
  <p class="bron">${esc(h.reden || '')} · id ${esc(h.id)} · OSM ${esc(h.datum?.osm || '?')}${h.datum?.wd ? ` · Wikidata ${esc(h.datum.wd)}` : ''}</p>`
}

export function boekHtml(boek) {
  if (!boek) return ''
  return `<dl class="feiten">
    <dt>Systeem</dt><dd>${esc(boek.systeem)}</dd>
    ${boek.reservering ? `<dt>Reserveren</dt><dd>${esc(boek.reservering)} <span class="bron">OpenStreetMap</span></dd>` : ''}
    <dt>Boeking open</dt><dd>${boek.boekingVanaf ? esc(boek.boekingVanaf) : 'onbekend (vul aan in je boekingslijst)'}</dd>
    ${boek.prijsHP != null ? `<dt>Halfpension</dt><dd>${boek.valuta} ${boek.prijsHP}${boek.prijsHPLid != null ? ` (lid ${boek.prijsHPLid})` : ''}</dd>` : ''}
    ${boek.tel ? `<dt>Telefoon</dt><dd><a href="tel:${esc(boek.tel.replace(/[^+\d]/g, ''))}">${esc(boek.tel)}</a></dd>` : ''}
    ${boek.mail ? `<dt>E-mail</dt><dd><a href="mailto:${esc(boek.mail)}">${esc(boek.mail)}</a></dd>` : ''}
  </dl>
  <div class="rij">${boek.links.map((l) => `<a class="knop knop--klein ${l.soort === 'boek' ? '' : 'knop--rand'}" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.tekst)}</a>`).join('')}<a class="knop knop--klein knop--ghost" href="${esc(boek.zoek)}" target="_blank" rel="noopener">Zoek de hut</a></div>
  <p class="bron">${esc(boek.bron.soort)}, laatst gecheckt ${esc(boek.bron.laatstGecheckt || '?')}</p>`
}

export function ferrataHtml(f, { route, eigen }) {
  if (!f) return '<p class="leeg">Onbekende ferrata.</p>'
  return `<div class="rij">${ferrataPil(eigen ?? f.rang)} <span class="klein">${ferrataLabelLang(eigen ?? f.rang)}${eigen != null ? ' (jouw eigen graad)' : ''}</span></div>
  <dl class="feiten">
    <dt>Graad (OSM)</dt><dd>${f.origineel?.length ? esc(f.origineel.join(', ')) : 'geen graad in OpenStreetMap'}${f.onbekendM ? ` <span class="pil pil--warn">${hmTekst(f.onbekendM)} zonder graad</span>` : ''}</dd>
    <dt>Genormaliseerd</dt><dd>${ferrataLabelLang(f.rang)} <span class="klein">via_ferrata_scale 1=A … 6=F; zwaarste stuk</span></dd>
    <dt>Lengte</dt><dd>${f.lengte ? kmTekst(f.lengte) : '?'}</dd>
    <dt>Hoogteverschil</dt><dd>${f.hm != null ? hmTekst(f.hm) : '?'}</dd>
    <dt>Geschatte tijd</dt><dd>${route?.tijd ? `~${tijdTekst(route.tijd)} (schatting)` : 'onbekend'}</dd>
    <dt>Instap</dt><dd>${f.instap ? `${f.instap[2] ? hmTekst(f.instap[2]) : ''} <span class="klein">${f.instap[1].toFixed(5)}, ${f.instap[0].toFixed(5)}</span>` : '?'}</dd>
    <dt>Uitstap</dt><dd>${f.uitstap ? `${f.uitstap[2] ? hmTekst(f.uitstap[2]) : ''} <span class="klein">${f.uitstap[1].toFixed(5)}, ${f.uitstap[0].toFixed(5)}</span>` : '?'}</dd>
    ${f.ladders ? `<dt>Ladders</dt><dd>${f.ladders}</dd>` : ''}
    ${f.eenrichting ? '<dt>Richting</dt><dd><span class="pil pil--warn">eenrichting</span> (deels) maar in één richting toegestaan volgens OSM, meestal alleen omhoog; de router houdt zich eraan</dd>' : ''}
  </dl>
  <label class="veld"><span>Eigen graad (geldt op dit toestel, telt mee in routes en voorstellen)</span><select id="eigen-graad" data-sleutel="${esc(f.sleutel || '')}"><option value="">Graad uit OpenStreetMap</option>${[[0, '0 (gezekerd)'], [1, 'A'], [1.5, 'A/B'], [2, 'B'], [2.5, 'B/C'], [3, 'C'], [3.5, 'C/D'], [4, 'D'], [4.5, 'D/E'], [5, 'E'], [6, 'F']].map(([v, t]) => `<option value="${v}" ${eigen === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  <p class="klein">Instap = laagste, uitstap = hoogste uiteinde (benadering). Graden uit OpenStreetMap kunnen ontbreken of verouderd zijn; controleer de staat van de ferrata vooraf.</p>
  ${f.web ? `<p>${link(f.web, 'Website')}</p>` : ''}
  <p class="bron">OpenStreetMap${f.relatie ? ` · relatie ${esc(f.relatie)}` : ''}</p>`
}

// ---------------- Dialogen: boekingslijst, kosten, vergelijken ----------------
export function boekingslijstHtml(rijen) {
  return `<p class="klein">Per nacht: boekingssysteem, links en wanneer je moet boeken. "Boeking open" komt alleen uit je eigen boekingslijst (<code>public/data/boeking.json</code>); het advies is een ervaringsregel, geen data.</p>
  <table class="tabel"><tr><th>Nacht</th><th>Hut</th><th>Systeem</th><th>Boeking open</th><th>Advies</th><th></th></tr>
  ${rijen.map((r, i) => `<tr><td>${i + 1}${r.nacht ? `<div class="klein">${datumTekst(r.nacht)}</div>` : ''}</td><td><b>${esc(r.hut.naam)}</b><div class="klein">${esc(r.hut.club || '')}${r.hut.capaciteit ? ` · ${r.hut.capaciteit} pl.` : ''}</div></td><td class="klein">${esc(r.info.systeem)}</td><td class="klein">${esc(r.boekVanaf || 'onbekend')}</td><td class="klein">${esc(r.advies)}</td><td>${r.info.links[0] ? `<a class="knop knop--klein" href="${esc(r.info.links[0].url)}" target="_blank" rel="noopener">${esc(r.info.links[0].tekst)}</a>` : r.info.tel ? `<a href="tel:${esc(r.info.tel)}">${esc(r.info.tel)}</a>` : `<a href="${esc(r.info.zoek)}" target="_blank" rel="noopener">zoek</a>`}</td></tr>`).join('')}
  </table>`
}

export function kostenHtml(k, opties) {
  return `<form id="kosten-form" class="rij" style="margin-bottom:8px">
    <label class="vink"><input type="checkbox" name="lid" ${opties.lid ? 'checked' : ''}> Lid van NKBV/Alpenverein (ledentarief)</label>
    <label class="veld" style="width:130px"><span>Personen</span><input type="number" name="personen" min="1" max="8" value="${opties.personen}"></label>
  </form>
  <table class="tabel">${k.regels.map((r) => `<tr><td>${esc(r.tekst)}<div class="klein">${esc(r.uitleg)}</div></td><td class="getal">€ ${r.bedrag}</td><td>${r.schatting ? '<span class="pil pil--warn">schatting</span>' : '<span class="pil pil--goed">uit lijst</span>'}</td></tr>`).join('')}
  <tr><th>Totaal per persoon</th><th class="getal">€ ${k.totaal}</th><th></th></tr></table>
  <p class="klein">Alle bedragen met "schatting" zijn eigen inschattingen van typische tarieven (2026), geen gegevens van de hutten of liften. Vul echte prijzen in je boekingslijst in om ze te vervangen.</p>`
}

export function vergelijkHtml(lijst) {
  if (lijst.length < 2) return '<p class="leeg">Kies 2 of 3 tochten om te vergelijken.</p>'
  const rij = (naam, f, beter) => {
    const w = lijst.map(f)
    const getallen = w.map((x) => (typeof x === 'number' ? x : null))
    const best = beter && getallen.every((x) => x != null) ? (beter === 'laag' ? Math.min(...getallen) : Math.max(...getallen)) : null
    return `<tr><th>${naam}</th>${w.map((x, i) => `<td class="${best != null && getallen[i] === best ? 'beste' : ''}">${typeof x === 'number' ? x.toLocaleString('nl-NL', { maximumFractionDigits: 1 }) : x}</td>`).join('')}</tr>`
  }
  return `<table class="vergelijk"><thead><tr><th></th>${lijst.map((t) => `<th>${esc(t.naam)}</th>`).join('')}</tr></thead><tbody>
    ${rij('Dagen', (t) => t.b.totaal.dagen)}
    ${rij('Totale tijd (u)', (t) => +t.b.totaal.uren.toFixed(1), 'laag')}
    ${rij('Afstand (km)', (t) => +(t.b.totaal.afstand / 1000).toFixed(1))}
    ${rij('Stijgen (m)', (t) => t.b.totaal.op, 'laag')}
    ${rij('Zwaarste dag (u)', (t) => +Math.max(...t.b.etappes.map((e) => e.stats?.uren || 0)).toFixed(1), 'laag')}
    ${rij('Hoogste punt (m)', (t) => t.b.totaal.hoogste)}
    ${rij('Zwaarste ferrata', (t) => ferrataLabel(t.b.totaal.maxFerrata))}
    ${rij('Ferrata-dagen', (t) => t.b.totaal.ferrataDagen, 'hoog')}
    ${rij('Lunchplekken', (t) => t.b.etappes.reduce((s, e) => s + (e.lunch?.length ? 1 : 0), 0), 'hoog')}
    ${rij('Gletsjer', (t) => (t.b.totaal.gletsjer ? 'ja' : 'nee'))}
    ${rij('Kosten p.p. (schatting)', (t) => t.kosten, 'laag')}
    ${rij('Hutten', (t) => t.b.etappes.filter((e) => e.naar?.hut).map((e) => esc(e.naar.naam)).join('<br>'))}
  </tbody></table>`
}

export function tochtenLijstHtml(lijst, gekozen) {
  if (!lijst.length) return '<p class="leeg">Nog geen opgeslagen tochten.</p>'
  return `${lijst.map((t) => `<div class="blok"><div class="rij rij--tussen"><label class="vink"><input type="checkbox" data-actie="kies-vergelijk" data-id="${esc(t.id)}" ${gekozen.has(t.id) ? 'checked' : ''}> <b>${esc(t.naam)}</b></label><span class="klein">${t.periode ? datumTekst(t.periode) : ''}</span></div><div class="klein">${t.huts} hutten</div><div class="rij" style="margin-top:6px"><button class="knop knop--klein" data-actie="open" data-id="${esc(t.id)}">Open</button><button class="knop knop--klein knop--ghost" data-actie="wis" data-id="${esc(t.id)}">Verwijderen</button></div></div>`).join('')}
  <button class="knop knop--rand" data-actie="vergelijk" ${gekozen.size < 2 ? 'disabled' : ''}>Vergelijk ${gekozen.size || ''} tochten</button>`
}

export function lagenHtml(lagen, basis) {
  const v = (k, t, extra = '') => `<label class="vink"><input type="checkbox" data-laag="${k}" ${lagen[k] ? 'checked' : ''}> ${t}</label>${extra}`
  const fl = `<div class="legenda">${[0, 1, 2, 3, 4, 5, 6].map((r) => `<span><i style="background:${ferrataKleur(r)}"></i>${ferrataLabel(r)}</span>`).join('')}<span><i style="background:${ferrataKleur(null)}"></i>?</span></div>`
  const sl = `<div class="legenda">${[1, 2, 3, 4, 5, 6].map((t) => `<span><i style="background:${sacKleur(t)}"></i>T${t}</span>`).join('')}<span><i style="background:${sacKleur(0)}"></i>?</span></div>`
  return `<div class="rij rij--tussen"><b>Lagen</b><select data-basis style="width:auto">${['topo', 'osm'].map((b) => `<option value="${b}" ${basis === b ? 'selected' : ''}>${b === 'topo' ? 'Topo' : 'Standaard'}</option>`).join('')}</select></div>
  ${v('ferrata', 'Via ferrata\'s (op graad)', fl)}${v('paden', 'Bergpaden (op SAC-graad, vanaf zoom 13)', sl)}${v('hutten', 'Hutten <span class="klein">(groen club, oranje privé, paars onbemand)</span>')}${v('eten', 'Eten (alm/restaurant)')}${v('toppen', 'Toppen')}${v('liften', 'Liften')}${v('ov', 'Ov-haltes')}${v('parkeren', 'Parkeren')}${v('gletsjers', 'Gletsjers')}${v('netwerk', 'Huttennetwerk (vooraf berekend)')}${v('wmt', 'Gemarkeerde routes (Waymarked Trails)')}
  <p class="klein" style="margin-top:6px">Paden en ferrata-lijnen laden per gebied bij inzoomen.</p>`
}

export function meerHtml({ meta, sync, syncStatus, tochtenAantal, versie }) {
  return `<div class="sectie-kop">Samen bekijken</div>
  ${sync.u && sync.r ? `<p class="klein">Gekoppeld (${esc(syncStatus || 'ok')}).</p><div class="rij"><button class="knop knop--klein" data-actie="sync-deel">Deel koppel-link</button><button class="knop knop--klein knop--ghost" data-actie="sync-los">Ontkoppelen</button></div>` : `<label class="veld"><span>Adres van je sync-worker</span><input id="sync-url" placeholder="https://…workers.dev" value="${esc(sync.u)}"></label><button class="knop knop--klein" data-actie="sync-start">Groep starten</button>`}
  <div class="sectie-kop">Back-up</div>
  <div class="rij"><button class="knop knop--klein knop--rand" data-actie="export">Back-up delen</button><button class="knop knop--klein knop--rand" data-actie="import">Back-up inlezen</button><span class="klein">${tochtenAantal} tochten</span></div>
  <div class="sectie-kop">App</div>
  <div class="rij"><button class="knop knop--klein knop--rand" data-actie="nu-bijwerken">Nu bijwerken</button><span class="klein">versie ${versie}</span></div>
  <div class="sectie-kop">Data en bronnen</div>
  <p class="klein">Data gebouwd ${esc(meta.gebouwd)}: ${meta.tellingen.hutten.toLocaleString('nl-NL')} hutten, ${meta.tellingen.ferratas.toLocaleString('nl-NL')} via ferrata's, ${meta.tegels.length} kaarttegels. <a href="https://github.com/oscardillewaard-ai/huttenkaart/blob/main/docs/COMPLEETHEID.md" target="_blank" rel="noopener">Compleetheidsrapport</a>.</p>
  <ul class="klein">${meta.bronnen.map((b) => `<li>${link(b.url, b.naam)}: ${esc(b.licentie)}</li>`).join('')}<li>${link(TRANSITOUS_BRON, 'Transitous')}: ov-planner (open data)</li><li>Kaarttegels: OpenTopoMap (CC-BY-SA), OpenStreetMap; routes: Waymarked Trails</li></ul>
  <p class="klein">Tijden zijn schattingen (DIN 33466/DAV; ferrata-tempo eigen aanname). Graden uit OpenStreetMap kunnen ontbreken of verouderd zijn. Controleer weer, sneeuw, staat van de ferrata en openingstijden. Broncode: ${link('https://github.com/oscardillewaard-ai/huttenkaart', 'github.com/oscardillewaard-ai/huttenkaart')}.</p>`
}

export function nieuwHtml(regels) {
  return `<ul>${regels.map((r) => `<li>${esc(r.tekst)}</li>`).join('')}</ul>`
}
