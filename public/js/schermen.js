// HTML voor de panelen. Alleen tekst maken, geen logica en geen DOM-toegang:
// app.js zet het in het paneel en koppelt de knoppen (data-actie).
import { ferrataKleur, sacKleur, FERRATA_KLEUR, SAC_KLEUR, FERRATA_ONBEKEND, SAC_ONBEKEND, WEG_KLEUR } from './kleuren.js'
import { ferrataLabel, ferrataLabelLang } from './graad.js'
import { hmTekst, kmTekst, tijdTekst } from './tijd.js'
import { profielSvg } from './profielgrafiek.js'
import { CHANGELOG, APP_VERSION } from './versie.js'

export const esc = (s) => String(s ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c])

const BRON = { osm: 'OpenStreetMap', wd: 'Wikidata', rf: 'refuges.info', dem: 'hoogtetegels (berekend)', afg: 'afgeleid van de eigenaar' }
const EIGENAAR = { ÖAV: 'Österreichischer Alpenverein', DAV: 'Deutscher Alpenverein', AVS: 'Alpenverein Südtirol', CAI: 'Club Alpino Italiano', SAC: 'Schweizer Alpen-Club', NF: 'Naturfreunde', prive: 'Particulier', onbekend: 'Onbekend' }

/** "Bron: OpenStreetMap, bewerkt 2024-05-12" voor één veld van een hut. */
function bronTekst(h, veld, meta) {
  const b = h.bron?.[veld]
  if (!b) return ''
  const datum = b === 'osm' ? h.datum?.osm : b === 'wd' ? h.datum?.wd : b === 'rf' ? h.datum?.rf : meta?.gebouwd
  const woord = b === 'osm' ? 'bewerkt' : b === 'dem' || b === 'afg' ? 'berekend' : 'opgehaald'
  return `<span class="bron">Bron: ${BRON[b]}${datum ? `, ${woord} ${esc(datum)}` : ''}</span>`
}

export const ferrataPil = (rang, tekst) =>
  `<span class="pil pil--ferrata" style="background:${ferrataKleur(rang)};${rang != null && rang <= 1 ? 'color:#1d2a24' : ''}" title="${esc(ferrataLabelLang(rang))}">${esc(tekst ?? `Ferrata ${ferrataLabel(rang)}`)}</span>`

export function graadPillen(s) {
  const p = []
  if (s.ferrata) p.push(ferrataPil(s.maxFerrata))
  if (s.maxSac) p.push(`<span class="pil" style="border:2px solid ${sacKleur(s.maxSac)}">T${s.maxSac}</span>`)
  else if (!s.ferrata) p.push('<span class="pil">T-graad onbekend</span>')
  if (s.ferrataOnbekend) p.push('<span class="pil pil--waarschuwing">ferrata-graad onbekend</span>')
  return p.join(' ')
}

const cijfers = (s) =>
  `<div class="cijfers"><span><b>${tijdTekst(s.uren)}</b></span><span>${kmTekst(s.afstand)}</span><span>↑ ${hmTekst(s.op)}</span><span>↓ ${hmTekst(s.af)}</span>${s.hoogste != null ? `<span>hoogste ${hmTekst(s.hoogste)}</span>` : ''}</div>`

// ---------------- Hut ----------------

export function hutHtml(h, { meta, inTocht, boek, dagtochten, bezig }) {
  const rij = (k, v) => (v ? `<dt>${k}</dt><dd>${v}</dd>` : '')
  const eig = h.eigenaar
  const gr = h.gegenrecht
  const zoek = encodeURIComponent(`${h.naam} reservieren`)
  const tel = h.contact?.tel ? `<a href="tel:${esc(h.contact.tel.replace(/[^\d+]/g, ''))}">${esc(h.contact.tel)}</a>` : ''
  const mail = h.contact?.mail ? `<a href="mailto:${esc(h.contact.mail)}">${esc(h.contact.mail)}</a>` : ''
  const web = h.contact?.web && /^https?:\/\//.test(h.contact.web) ? `<a href="${esc(h.contact.web)}" target="_blank" rel="noopener">${esc(h.contact.web.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40))}</a>` : ''
  return `
  <div class="rij" style="margin:4px 0 10px">
    <span class="pil">${h.soort === 'bemand' ? 'Bemande hut' : 'Onbemand / bivak'}</span>
    ${h.hoogte != null ? `<span class="pil">${h.hoogte} m</span>` : ''}
    ${h.n == null ? '<span class="pil pil--waarschuwing">niet aan een pad te koppelen</span>' : ''}
  </div>
  <dl class="feiten">
    ${rij('Hoogte', h.hoogte != null ? `${h.hoogte} m<br>${bronTekst(h, 'hoogte', meta)}` : '<span class="klein">onbekend</span>')}
    ${rij('Eigenaar', `${esc(EIGENAAR[eig.klasse])}${eig.tekst ? ` <span class="klein">(${esc(eig.tekst)})</span>` : ''}<br>${bronTekst(h, 'eigenaar', meta)}`)}
    ${rij('Slaapplaatsen', h.capaciteit != null ? `${h.capaciteit}<br>${bronTekst(h, 'capaciteit', meta)}` : '<span class="klein">onbekend: vraag het na</span>')}
    ${rij('Seizoen', h.seizoen ? `${esc(h.seizoen)}<br>${bronTekst(h, 'seizoen', meta)}` : '<span class="klein">onbekend: controleer de openingstijden bij de hut</span>')}
    ${rij('Contact', [tel, mail, web].filter(Boolean).join('<br>') || '<span class="klein">geen contactgegevens in de bronnen</span>')}
    ${rij('Ledenkorting', `<b>${gr.waarde === 'ja' ? 'Gegenrecht verwacht' : gr.waarde === 'nee' ? 'Waarschijnlijk niet' : gr.waarde === 'mogelijk' ? 'Mogelijk' : 'Onbekend'}</b><br><span class="klein">${esc(gr.uitleg)}</span>`)}
    ${rij('Reserveren', `${web ? `${web}<br>` : ''}<a href="https://www.hut-reservation.org/" target="_blank" rel="noopener">hut-reservation.org</a> · <a href="https://duckduckgo.com/?q=${zoek}" target="_blank" rel="noopener">zoek de hut</a><br><span class="klein">Alleen links: Huttenkaart boekt niets en haalt geen beschikbaarheid op.</span>`)}
  </dl>
  <div class="rij" style="margin-top:14px">
    ${h.n != null ? `<button class="knop vul" data-actie="hut-toevoegen" data-id="${esc(h.id)}">${inTocht ? 'Nog een keer toevoegen' : 'Toevoegen aan tocht'}</button>` : ''}
    <button class="knop knop--rand" data-actie="hut-bereik" data-id="${esc(h.id)}">Bereik</button>
  </div>
  ${boek !== undefined ? boekingHtml(h, boek) : ''}
  <h3>Via ferrata's in de buurt</h3>
  ${bezig ? '<p class="klein">Zoeken…</p>' : dagtochtenHtml(dagtochten)}
  <p class="bron">Gegevens: ${meta ? meta.bronnen.map((b) => esc(b.naam)).join(', ') : ''}. Controleer altijd bij de hut of hij open is.</p>`
}

function boekingHtml(h, boek) {
  const st = boek?.status || ''
  return `<h3>Mijn boeking (voor deze tocht)</h3>
  <div class="keuze" role="group" aria-label="Boekingsstatus">
    ${[['', 'Nog niets'], ['gebeld', 'Gebeld'], ['geboekt', 'Geboekt']].map(([v, t]) => `<button data-actie="boek-status" data-id="${esc(h.id)}" data-waarde="${v}" aria-pressed="${st === v}">${t}</button>`).join('')}
  </div>`
}

export function dagtochtenHtml(lijst) {
  if (!lijst) return ''
  if (!lijst.length) return '<p class="leeg">Geen via ferrata\'s binnen bereik als dagtocht gevonden met je huidige instellingen.</p>'
  return `<p class="klein">Heen over een wandelpad, over de ferrata, terug naar de hut. Ook geschikt als rustdag.</p>` +
    lijst.slice(0, 8).map((d) => `<button class="kaartje" style="width:100%;text-align:left;cursor:pointer" data-actie="toon-ingang" data-lon="${d.ingang[0]}" data-lat="${d.ingang[1]}">
      <h4>${esc(d.naam)}</h4>
      <div class="rij">${ferrataPil(d.rang, d.onbekend && d.rang == null ? 'graad onbekend' : undefined)} ${d.grensOverschreden ? '<span class="pil pil--waarschuwing">boven je graad-limiet</span>' : ''}</div>
      <div class="cijfers"><span><b>${tijdTekst(d.uren)}</b> totaal</span><span>${kmTekst(d.afstand)}</span><span>↑ ${hmTekst(d.op)}</span><span>ferrata ${Math.round(d.ferrataM)} m</span></div></button>`).join('')
}

// ---------------- Verbinding ----------------

export function verbindingHtml(v, A, B) {
  const kant = (s, van, naar) =>
    s ? `<div class="kaartje"><h4>${esc(van)} → ${esc(naar)}</h4>${cijfers(s)}<div class="rij" style="margin-top:6px">${graadPillen(s)}${s.ferrata ? `<span class="pil">ferrata ${Math.round(s.ferrataM)} m</span>` : '<span class="pil pil--goed">zonder ferrata</span>'}</div></div>` : ''
  return `${kant(v.ab, A.naam, B.naam)}${kant(v.ba, B.naam, A.naam)}
  <div class="rij" style="margin-top:12px">
    <button class="knop vul" data-actie="verbinding-tocht" data-a="${esc(v.a)}" data-b="${esc(v.b)}">Nieuwe tocht met deze etappe</button>
    <button class="knop knop--rand" data-actie="verbinding-toon" data-a="${esc(v.a)}" data-b="${esc(v.b)}">Route tonen</button>
  </div>
  <p class="klein">Tijden volgens de DAV/SAC-formule (4 km/u, 300 m/u omhoog, 500 m/u omlaag); op een ferrata telt een langzamer tempo naar graad.</p>`
}

// ---------------- Ontdek (generator) ----------------

export function ontdekHtml({ opties, profiel, startNaam, zoek, zoekLijst, bezig, resultaat, fout }) {
  const o = opties
  const ferr = profiel.modus !== 'wandel'
  return `
  <form id="ontdek-form" class="stapel" autocomplete="off">
    <div class="veld">
      <label for="start-zoek">Startpunt</label>
      <input id="start-zoek" type="search" placeholder="Hut, dorp, lift of parkeerplaats" value="${esc(zoek ?? startNaam ?? '')}" />
      <div id="zoek-lijst">${zoekLijstHtml(zoekLijst)}</div>
      <div class="rij"><button type="button" class="knop knop--rand knop--klein" data-actie="start-kaart">Tik op de kaart</button>${startNaam ? `<span class="klein">Gekozen: <b>${esc(startNaam)}</b></span>` : '<span class="klein">Nog geen start gekozen</span>'}</div>
    </div>
    <div class="veld"><span class="label">Tochttype</span>
      <div class="keuze" role="group" aria-label="Tochttype">
        ${[['wandel', 'Wandelen'], ['combi', 'Combinatie'], ['ferrata', 'Ferrata']].map(([v, t]) => `<button type="button" data-actie="profiel-modus" data-waarde="${v}" aria-pressed="${profiel.modus === v}">${t}</button>`).join('')}
      </div></div>
    <div class="veld"><span class="label">Vorm</span>
      <div class="keuze" role="group" aria-label="Vorm">
        ${[['lus', 'Lus (terug naar start)'], ['lineair', 'Lineair']].map(([v, t]) => `<button type="button" data-actie="opt-vorm" data-waarde="${v}" aria-pressed="${o.vorm === v}">${t}</button>`).join('')}
      </div></div>
    <div class="veld"><span class="label">Aantal dagen</span>
      <div class="stepper"><button type="button" data-actie="opt-dagen" data-waarde="-1" aria-label="Eén dag minder">−</button><output aria-live="polite">${o.dagen} dagen · ${o.dagen - 1} nachten</output><button type="button" data-actie="opt-dagen" data-waarde="1" aria-label="Eén dag meer">+</button></div></div>
    <div class="veld"><label for="opt-uren">Maximaal per dag: <b>${tijdTekst(o.maxUurPerDag)}</b></label>
      <input id="opt-uren" type="range" min="3" max="10" step="0.5" value="${o.maxUurPerDag}" /></div>
    ${ferr ? `<div class="veld"><label for="opt-graad">Hoogste ferrata-graad</label>
      <select id="opt-graad">${[['0', 'A− (K0)'], ['1', 'A (K1)'], ['2', 'B (K2)'], ['3', 'C (K3)'], ['4', 'D (K4)'], ['5', 'E (K5)']].map(([v, t]) => `<option value="${v}" ${Number(profiel.maxFerrata) === Number(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <label class="schakel"><span>Ferrata's zonder bekende graad toestaan</span><input type="checkbox" id="opt-onbekend" ${profiel.onbekendFerrata ? 'checked' : ''} /></label>` : ''}
    <div class="veld"><label for="opt-sac">Hoogste padmoeilijkheid</label>
      <select id="opt-sac">${[['2', 'T2 · bergwandelen'], ['3', 'T3 · pittig bergwandelen'], ['4', 'T4 · alpien wandelen'], ['5', 'T5 · pittig alpien']].map(([v, t]) => `<option value="${v}" ${profiel.maxSac === Number(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="veld"><label for="opt-hoogte">Hoogste punt</label>
      <select id="opt-hoogte">${[[2500, 'tot 2.500 m'], [2800, 'tot 2.800 m'], [3300, 'tot 3.300 m'], [9000, 'geen limiet']].map(([v, t]) => `<option value="${v}" ${o.maxHoogte === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <label class="schakel"><span>Onbemande hutten en bivakken meenemen</span><input type="checkbox" id="opt-onbemand" ${o.onbemand ? 'checked' : ''} /></label>
    <button class="knop" type="submit" ${bezig ? 'disabled' : ''}>${bezig ? 'Bezig met zoeken…' : 'Stel tochten voor'}</button>
    ${fout ? `<p class="pil pil--waarschuwing" role="alert">${esc(fout)}</p>` : ''}
  </form>
  ${resultaat ? resultatenHtml(resultaat) : ''}`
}

export const zoekLijstHtml = (lijst) => (lijst?.length ? `<ul class="zoeklijst">${lijst.map((z) => `<li><button type="button" data-actie="start-kies" data-type="${z.type}" data-id="${esc(z.id)}">${esc(z.naam)} <span class="klein">${esc(z.soort)}</span></button></li>`).join('')}</ul>` : '')

export function resultatenHtml(r) {
  if (!r.tochten.length) {
    return `<h3>Resultaat</h3><p class="leeg">Geen tocht gevonden. Probeer meer uren per dag, een hogere graad, een lineaire tocht of een ander startpunt.${r.opmerking ? ` ${esc(r.opmerking)}` : ''}</p>`
  }
  return `<h3>Voorstellen (${r.onderzocht} reeksen onderzocht${r.afgekapt ? ', afgekapt' : ''})</h3>` + r.tochten.map((t, i) => `
  <article class="kaartje">
    <h4>${i + 1}. ${t.hutNamen.map((n) => esc(n.split(' - ')[0])).join(' → ')} <span class="pil pil--goed">score ${t.score}</span></h4>
    ${cijfers({ ...t.totaal })}
    <div class="rij" style="margin-top:6px">${t.totaal.maxFerrata != null ? ferrataPil(t.totaal.maxFerrata) : '<span class="pil pil--goed">zonder ferrata</span>'}${t.etappes.map((e, j) => `<span class="pil" title="Dag ${j + 1}">${j + 1}: ${tijdTekst(e.stats.uren)}${e.soort === 'ferrata' ? ' ⛓' : ''}</span>`).join('')}</div>
    <ul class="redenen">${t.redenen.map((x) => `<li><span class="${x.goed ? 'goed' : 'let-op'}">${x.goed ? '✓' : '!'}</span><span>${esc(x.tekst)}</span></li>`).join('')}</ul>
    ${t.tips?.length ? `<p class="klein"><b>Rustdag-tips:</b> ${t.tips.map((x) => `${esc(x.naam.split(' - ')[0])}: ${x.tochten.map((d) => esc(d.naam)).join(', ')}`).join(' · ')}</p>` : ''}
    <div class="rij" style="margin-top:8px"><button class="knop vul" data-actie="voorstel-open" data-i="${i}">Bekijk en pas aan</button></div>
  </article>`).join('')
}

// ---------------- Tocht ----------------

export function tochtHtml({ huidig, berekend, actief, altAan, lijst, opgeslagen, profiel, hutNaam, kiesModus }) {
  const lijstHtml = lijst.length
    ? `<h3>Mijn tochten</h3><div class="stapel">${lijst.map((t) => `<div class="kaartje ${t.id === huidig?.id ? 'kaartje--actief' : ''}"><div class="rij"><button class="knop knop--ghost vul" style="justify-content:flex-start;font-weight:650" data-actie="tocht-open" data-id="${esc(t.id)}">${esc(t.naam)} <span class="klein">· ${t.dagen} dag${t.dagen === 1 ? '' : 'en'}</span></button><button class="knop knop--ghost knop--icoon" aria-label="Tocht ${esc(t.naam)} verwijderen" data-actie="tocht-weg" data-id="${esc(t.id)}"><svg class="ic"><use href="#i-prullenbak"/></svg></button></div></div>`).join('')}</div>`
    : ''
  if (!huidig || (!huidig.plan.huts.length && !huidig.plan.start)) {
    return `<p class="leeg">Nog geen tocht. Tik op de kaart hutten aan in de volgorde van je tocht, of laat <b>Ontdek</b> een voorstel doen.</p>
    <div class="rij"><button class="knop vul" data-actie="tab" data-tab="ontdek">Naar Ontdek</button><button class="knop knop--rand" data-actie="tocht-nieuw">Lege tocht maken</button></div>${lijstHtml}`
  }
  const t = berekend?.totaal
  const p = huidig.plan
  return `
  <div class="veld"><label for="tocht-naam">Naam van de tocht</label><input id="tocht-naam" type="text" maxlength="80" value="${esc(huidig.naam)}" /></div>
  ${t ? `<div class="kaartje" style="margin-top:10px"><div class="cijfers"><span><b>${t.dagen} dag${t.dagen === 1 ? '' : 'en'}</b></span><span>${tijdTekst(t.uren)}</span><span>${kmTekst(t.afstand)}</span><span>↑ ${hmTekst(t.op)}</span><span>↓ ${hmTekst(t.af)}</span><span>hoogste ${t.hoogste != null ? hmTekst(t.hoogste) : '–'}</span></div>
    <div class="rij" style="margin-top:6px">${t.maxFerrata != null ? ferrataPil(t.maxFerrata) : '<span class="pil pil--goed">zonder ferrata</span>'}${t.ferrataDagen ? `<span class="pil">${t.ferrataDagen} ferrata-dag${t.ferrataDagen === 1 ? '' : 'en'}</span>` : ''}${t.onbekendeGraad ? '<span class="pil pil--waarschuwing">graad onbekend</span>' : ''}</div></div>` : ''}
  <div class="rij" style="margin-top:10px">
    <button class="knop knop--rand knop--klein" data-actie="start-zet" aria-pressed="${kiesModus === 'start'}">${p.start ? `Start: ${esc(p.start.naam || 'punt').slice(0, 24)}` : 'Startpunt kiezen'}</button>
    <button class="knop knop--rand knop--klein" data-actie="eind-zet" aria-pressed="${kiesModus === 'eind'}">${p.eind ? `Einde: ${esc(p.eind.naam || 'punt').slice(0, 24)}` : 'Eindpunt kiezen'}</button>
    ${p.start || p.eind ? '<button class="knop knop--ghost knop--klein" data-actie="start-eind-weg">Wis start/einde</button>' : ''}
  </div>
  ${kiesModus ? `<p class="pil pil--goed" role="status">Tik op de kaart op een hut, dorp of een plek voor het ${kiesModus === 'start' ? 'startpunt' : 'eindpunt'}.</p>` : ''}
  <h3>Hutten (nachten)</h3>
  ${p.huts.length ? `<ol style="padding-left:20px;margin:0;display:grid;gap:4px">${p.huts.map((id, i) => `<li><div class="rij"><span class="vul">${esc((hutNaam(id) || id).split(' - ')[0])}</span>
    <button class="knop knop--ghost knop--icoon knop--klein" aria-label="Omhoog" data-actie="hut-omhoog" data-i="${i}" ${i === 0 ? 'disabled' : ''}><svg class="ic"><use href="#i-pijl-op"/></svg></button>
    <button class="knop knop--ghost knop--icoon knop--klein" aria-label="Omlaag" data-actie="hut-omlaag" data-i="${i}" ${i === p.huts.length - 1 ? 'disabled' : ''}><svg class="ic"><use href="#i-pijl-neer"/></svg></button>
    <button class="knop knop--ghost knop--icoon knop--klein" aria-label="Verwijderen" data-actie="hut-weg" data-i="${i}"><svg class="ic"><use href="#i-x"/></svg></button></div></li>`).join('')}</ol>` : '<p class="klein">Nog geen hutten: tik er een aan op de kaart.</p>'}
  <h3>Etappes</h3>
  ${berekend?.etappes.length ? berekend.etappes.map((e, i) => etappeHtml(e, i, actief === i, altAan, huidig)).join('') : '<p class="klein">Voeg minstens twee punten toe voor een etappe.</p>'}
  <h3>Instellingen van deze tocht</h3>${profielHtml(profiel)}
  <div class="rij" style="margin-top:14px">
    <button class="knop vul" data-actie="gpx" data-dag="all" ${berekend?.etappes.some((e) => e.codes) ? '' : 'disabled'}><svg class="ic"><use href="#i-gpx"/></svg>GPX hele tocht</button>
    ${opgeslagen ? '' : '<button class="knop knop--rand" data-actie="tocht-bewaar">Bewaar tocht</button>'}
  </div>
  <div class="veld" style="margin-top:12px"><label for="tocht-notitie">Notities</label><textarea id="tocht-notitie" maxlength="2000">${esc(huidig.notitie)}</textarea></div>
  ${lijstHtml}`
}

export function profielHtml(profiel) {
  return `<div class="stapel">
    <div class="keuze" role="group" aria-label="Type">${[['wandel', 'Wandelen'], ['combi', 'Combinatie'], ['ferrata', 'Ferrata']].map(([v, t]) => `<button data-actie="profiel-modus" data-waarde="${v}" aria-pressed="${profiel.modus === v}">${t}</button>`).join('')}</div>
    ${profiel.modus !== 'wandel' ? `<div class="veld"><label for="opt-graad">Hoogste ferrata-graad</label><select id="opt-graad">${[['0', 'A− (K0)'], ['1', 'A (K1)'], ['2', 'B (K2)'], ['3', 'C (K3)'], ['4', 'D (K4)'], ['5', 'E (K5)'], ['6', 'F (K6)']].map(([v, t]) => `<option value="${v}" ${Number(profiel.maxFerrata) === Number(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <label class="schakel"><span>Ferrata's zonder bekende graad toestaan</span><input type="checkbox" id="opt-onbekend" ${profiel.onbekendFerrata ? 'checked' : ''} /></label>` : ''}
    <div class="veld"><label for="opt-sac">Hoogste padmoeilijkheid</label><select id="opt-sac">${[['2', 'T2'], ['3', 'T3'], ['4', 'T4'], ['5', 'T5'], ['6', 'T6']].map(([v, t]) => `<option value="${v}" ${profiel.maxSac === Number(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="veld"><label for="opt-tempo">Wandeltempo: <b>${profiel.tempo === 1 ? 'normaal' : profiel.tempo > 1 ? `${Math.round((profiel.tempo - 1) * 100)}% sneller` : `${Math.round((1 - profiel.tempo) * 100)}% langzamer`}</b></label><input id="opt-tempo" type="range" min="0.7" max="1.4" step="0.05" value="${profiel.tempo}" /></div>
  </div>`
}

function etappeHtml(e, i, actief, altAan, huidig) {
  if (e.fout) return `<div class="kaartje"><h4>Dag ${i + 1}: ${esc(e.van?.naam || '?')} → ${esc(e.naar?.naam || '?')}</h4><p class="pil pil--waarschuwing">${esc(e.fout)}</p><p class="klein">Verhoog je graad-limiet of kies een andere hut.</p></div>`
  const s = e.stats
  const fer = s.ferrataLijst.map((f) => `${esc(f.naam || 'ferrata zonder naam')} (${f.rang == null ? 'graad onbekend' : ferrataLabel(f.rang)}, ${Math.round(f.m)} m)`).join(', ')
  return `<article class="kaartje ${actief ? 'kaartje--actief' : ''}" data-etappe="${i}">
    <button class="knop knop--ghost" style="width:100%;justify-content:flex-start;text-align:left;padding:0;min-height:0;font-weight:700;font-size:16px" data-actie="etappe-kies" data-i="${i}" aria-expanded="${actief}">Dag ${i + 1}: ${esc(e.van.naam.split(' - ')[0])} → ${esc(e.naar.naam.split(' - ')[0])}</button>
    ${cijfers(s)}
    <div class="rij" style="margin-top:6px">${graadPillen(s)}${s.wegM > 300 ? `<span class="pil">${Math.round((s.wegM / s.afstand) * 100)}% weg</span>` : ''}${e.vias ? '<span class="pil">aangepast pad</span>' : ''}</div>
    ${fer ? `<p class="klein">Via ferrata: ${fer}.</p>` : ''}
    ${actief ? `
      <div id="profiel-${i}" style="margin-top:8px"></div>
      <div class="profiel-tekst" id="profiel-tekst">Veeg over het profiel voor hoogte en helling.</div>
      <p class="klein">Sleep het ronde handvat op de kaart naar een ander pad om deze etappe aan te passen.${e.vias ? ' <button class="knop knop--ghost knop--klein" data-actie="vias-wis" data-i="' + i + '">Terug naar de snelste route</button>' : ''}</p>
      ${e.alt ? `<div class="rij"><button class="knop knop--rand knop--klein" data-actie="alt-toon" aria-pressed="${altAan}">${altAan ? 'Verberg' : 'Toon'} wandelalternatief</button><span class="klein">${e.alt.soort === 'ferrata' ? 'zonder ferrata' : 'met lagere T-graad'}: ${e.alt.verschil.uren >= 0 ? '+' : '−'}${tijdTekst(Math.abs(e.alt.verschil.uren))}, ${e.alt.verschil.op >= 0 ? '+' : '−'}${Math.abs(Math.round(e.alt.verschil.op))} m stijgen</span></div>` : '<p class="klein">Er is geen eenvoudiger alternatief voor het moeilijkste stuk.</p>'}
      <div class="rij" style="margin-top:8px"><button class="knop knop--rand knop--klein" data-actie="gpx" data-dag="${i}"><svg class="ic"><use href="#i-gpx"/></svg>GPX dag ${i + 1}</button></div>
      ${(() => { const h = e.naar.hut; return h ? boekingHtml(h, huidig.boek?.[h.id]) : '' })()}` : ''}
  </article>`
}

// ---------------- Lagen, gebied, meer ----------------

export function lagenHtml({ lagen, basis, netwerkUren, bezigNetwerk }) {
  const rij = (k, t) => `<label class="schakel"><span>${t}</span><input type="checkbox" data-laag="${k}" ${lagen[k] ? 'checked' : ''} /></label>`
  const ferr = [0, 1, 2, 3, 4, 5, 6].map((r) => `<span><i style="background:${FERRATA_KLEUR[r]}"></i>${r === 0 ? 'A−' : 'ABCDEF'[r - 1]}</span>`).join('')
  const sac = [1, 2, 3, 4, 5, 6].map((t) => `<span><i style="background:${SAC_KLEUR[t]}"></i>T${t}</span>`).join('')
  return `<div class="keuze" role="group" aria-label="Kaartstijl" style="margin-bottom:8px">${[['topo', 'Topo'], ['osm', 'Standaard']].map(([v, t]) => `<button data-actie="basis" data-waarde="${v}" aria-pressed="${basis === v}">${t}</button>`).join('')}</div>
  ${rij('ferrata', 'Via ferrata\'s (kleur = graad)')}${rij('paden', 'Bergpaden (kleur = T-graad, vanaf zoom 12)')}${rij('wmt', 'Gemarkeerde routes (Waymarked Trails)')}${rij('hutten', 'Hutten')}${rij('netwerk', 'Huttennetwerk')}${rij('toppen', 'Toppen en passen')}${rij('liften', 'Liften')}${rij('dal', 'Haltes, parkeren en dorpen')}${rij('wegen', 'Wegen')}
  <div class="veld"><label for="netwerk-uren">Netwerk: verbindingen tot <b>${tijdTekst(netwerkUren)}</b>${bezigNetwerk ? ' (rekenen…)' : ''}</label><input id="netwerk-uren" type="range" min="2" max="10" step="0.5" value="${netwerkUren}" /></div>
  <h3>Legenda</h3>
  <div class="legenda"><div><b>Via ferrata</b> (dikke lijn, wit omrand)</div><div class="rij">${ferr}<span><i style="background:${FERRATA_ONBEKEND}"></i>onbekend</span></div>
  <div><b>Bergpad</b> (dunne lijn)</div><div class="rij">${sac}<span><i style="background:${SAC_ONBEKEND}"></i>onbekend</span><span><i style="background:${WEG_KLEUR}"></i>weg</span></div>
  <div>Huttennetwerk: een lijn tussen twee hutten die je binnen de gekozen tijd kunt verbinden zonder langs een andere hut te komen; de kleur is de zwaarste graad.</div></div>`
}

export function gebiedHtml(regios, actief) {
  return `<div class="stapel">${regios.map((r) => `<button class="kaartje ${r.id === actief ? 'kaartje--actief' : ''}" style="text-align:left;cursor:pointer" data-actie="gebied" data-id="${esc(r.id)}"><h4>${esc(r.naam)}</h4><span class="klein">${esc(r.subtitel)}</span></button>`).join('')}</div>
  <p class="klein" style="margin-top:12px">Meer gebieden toevoegen: zie README (één regel in <code>data/regios.json</code> en <code>npm run data</code>).</p>`
}

export function meerHtml({ ik, sync, syncStatus, persistent, meta, tochtenAantal }) {
  const gekoppeld = sync.u && sync.r
  return `<div class="stapel">
  <div class="veld"><label for="mijn-naam">Jouw naam (bij wie een tocht is gemaakt)</label><input id="mijn-naam" type="text" maxlength="40" value="${esc(ik)}" placeholder="Bijvoorbeeld Oscar" /></div>

  <section><h3>Samen bekijken</h3>
    ${gekoppeld ? `<p>Gekoppeld: wijzigingen gaan automatisch naar de andere telefoon. <span class="pil ${syncStatus === 'ok' ? 'pil--goed' : ''}">${esc(syncStatus || '…')}</span></p>
      <div class="rij"><button class="knop vul" data-actie="koppel-deel">Deel koppel-link</button><button class="knop knop--rand" data-actie="sync-nu">Nu synchroniseren</button><button class="knop knop--gevaar" data-actie="sync-stop">Ontkoppelen</button></div>
      <p class="klein">Iedereen met deze link kan je tochten zien en wijzigen. Deel hem alleen met je vriendin.</p>`
    : `<p class="klein">Zet je tochten op beide telefoons met een eigen gratis Cloudflare Worker (stappen in de README). De groepscode is het enige wachtwoord.</p>
      <div class="veld"><label for="sync-url">Adres van de sync-worker</label><input id="sync-url" type="text" inputmode="url" placeholder="https://huttenkaart.jouwnaam.workers.dev" value="${esc(sync.u)}" /></div>
      <div class="rij"><button class="knop vul" data-actie="sync-start">Groep starten</button></div>`}
  </section>

  <section><h3>Gegevens van dit gebied</h3>
    ${meta ? `<p><b>${esc(meta.naam)}</b>: ${meta.tellingen.hutten} hutten, ${meta.tellingen.ferrataBogen} ferrata-stukken, gebouwd op ${esc(meta.gebouwd)}.</p>
    <ul class="klein" style="padding-left:18px;margin:4px 0">${meta.bronnen.map((b) => `<li><a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.naam)}</a>: ${esc(b.licentie)}${b.datum ? `, opgehaald ${esc(b.datum)}` : ''}</li>`).join('')}</ul>` : ''}
    <p class="klein">Kaarttegels: OpenTopoMap en OpenStreetMap; gemarkeerde routes: Waymarked Trails. De attributie staat rechtsonder in de kaart.</p>
  </section>

  <section><h3>Back-up</h3>
    <p class="klein">${tochtenAantal} tocht${tochtenAantal === 1 ? '' : 'en'} staan alleen op dit toestel (en in de groep als je gekoppeld bent).</p>
    <div class="rij"><button class="knop knop--rand" data-actie="export">Back-up delen</button><button class="knop knop--rand" data-actie="import">Back-up inlezen</button></div>
    <input type="file" id="import-bestand" accept="application/json,.json" hidden />
    <p class="klein">Opslag: ${persistent === true ? 'blijvend ✓' : persistent === false ? 'niet blijvend: installeer de app op je beginscherm en maak af en toe een back-up' : 'onbekend'}</p>
  </section>

  <section><h3>App</h3>
    <p>Versie ${APP_VERSION}. <button class="knop knop--ghost knop--klein" data-actie="nieuw">Wat is er nieuw?</button></p>
    <div class="rij"><button class="knop knop--rand" data-actie="bijwerken">Nu bijwerken</button></div>
    <p class="klein">Op de iPhone: Safari → deel-icoon → "Zet op beginscherm". Op Android: Chrome → menu → "App installeren".</p>
  </section>

  <section><h3>Veiligheid</h3>
    <p class="klein">Huttenkaart is een hulpmiddel bij het plannen, geen gids. Tijden zijn schattingen (DAV/SAC-formule; voor ferrata's een aanname). Graden en paden komen uit OpenStreetMap en kunnen ontbreken of verouderd zijn; hoogtes komen uit open hoogtetegels. Controleer weer, sneeuw, de staat van een ferrata en de openingstijden van een hut vooraf, en neem een eigen kaart mee.</p>
  </section></div>`
}

export function nieuwHtml(sinds = 0) {
  return CHANGELOG.filter((c) => c.v > sinds).map((c) => `<p><b>Versie ${c.v}</b><br>${esc(c.tekst)}</p>`).join('') || '<p>Je hebt de nieuwste versie.</p>'
}

export { profielSvg }

/** Paneel van één ferrata: gegevens en een eigen graad. */
export function ferrataHtml({ lengte, op, osm, eigen, onbekend }) {
  const opties = [[0, 'A− (K0)'], [1, 'A (K1)'], [1.5, 'A/B'], [2, 'B (K2)'], [2.5, 'B/C'], [3, 'C (K3)'], [3.5, 'C/D'], [4, 'D (K4)'], [4.5, 'D/E'], [5, 'E (K5)'], [6, 'F (K6)']]
  return `<div class="rij">${ferrataPil(eigen ?? osm, eigen != null ? `Jouw graad ${ferrataLabel(eigen)}` : osm == null ? 'Graad onbekend' : undefined)}</div>
  <dl class="feiten" style="margin-top:8px"><dt>Lengte</dt><dd>${Math.round(lengte)} m</dd><dt>Stijgen</dt><dd>${Math.round(op)} m</dd>
  <dt>Volgens OSM</dt><dd>${osm == null ? 'geen graad bekend' : esc(ferrataLabelLang(osm))}${onbekend && osm != null ? ' <span class="klein">(sommige stukken zonder graad)</span>' : ''}<br><span class="bron">Bron: OpenStreetMap, via_ferrata_scale</span></dd></dl>
  <div class="veld" style="margin-top:12px"><label for="eigen-graad">Jouw graad voor deze ferrata</label>
    <select id="eigen-graad"><option value="">${osm == null ? 'Onbekend (zoals OSM)' : `Zoals OSM (${esc(ferrataLabel(osm))})`}</option>${opties.map(([v, t]) => `<option value="${v}" ${eigen === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
  <p class="klein">Geldt voor de hele ferrata, op dit toestel, en telt mee in het netwerk, je routes en de generator. Een ferrata zonder graad wordt standaard overgeslagen als je "zonder bekende graad" uit hebt staan.</p>`
}
