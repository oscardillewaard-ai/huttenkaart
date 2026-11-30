// Browsertest op een pc-scherm (1440 × 900) en kort op een telefoon (390 × 844), via de knoppen zoals een gebruiker.
//   node scripts/serve.mjs &    daarna    node tests/e2e.mjs [uitvoermap]
// Test het KLAAR-scenario: begin september een 4–5-daagse tocht met max. graad C rond de Rosengarten en rond de
// Dachstein, met startpunt, terugweg, ferrata's als doorgang/extra, lunch, boekingslijst, kosten, GPX en PDF-gids,
// plus een wandelvariant zonder ferrata.
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const URL = process.env.URL || 'http://localhost:8766/huttenkaart/'
const UIT = process.argv[2] || 'test-uitvoer/e2e'
const pad = process.env.CHROMIUM_PAD || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const OV = process.env.GEEN_OV ? false : true // Transitous echt aanroepen (zet GEEN_OV=1 zonder internet)
await mkdir(UIT, { recursive: true })

const browser = await chromium.launch(pad ? { executablePath: pad } : {})
let geslaagd = 0
const stap = (naam) => { geslaagd++; console.log(`  ✓ ${naam}`) }
const verslag = {}

async function nieuwePagina(viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true, locale: 'nl-NL' })
  const p = await ctx.newPage()
  const fouten = []
  p.on('pageerror', (e) => fouten.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error' && !/tile\.|opentopomap|openstreetmap|waymarkedtrails|net::ERR|Failed to load resource/.test(m.text())) fouten.push(m.text()) })
  await p.goto(URL)
  await p.waitForSelector('body[data-klaar="1"]', { timeout: 90_000 })
  p.fouten = fouten
  return p
}

async function genereer(p, { regio, dagen, modus = 'combi', maxFerrata = '3', vorm = 'lus', van = '2027-09-02', ferrataKeuze = '1', toppen = '0', asfalt = false }) {
  await p.click('[data-tab="plan"]')
  // Na een eerdere zoekvraag staan de voorstellen er; het formulier gaat open via "Wijzig"
  if (await p.locator('[data-actie="wijzig-criteria"]').count()) await p.click('[data-actie="wijzig-criteria"]')
  await p.selectOption('#plan-form [name=regio]', regio)
  await p.fill('#plan-form [name=van]', van)
  await p.fill('#plan-form [name=dagen]', String(dagen))
  await p.check(`#plan-form [name=modus][value=${modus}]`, { force: true })
  if (modus !== 'wandel') await p.selectOption('#plan-form [name=maxFerrata]', maxFerrata)
  await p.check(`#plan-form [name=vorm][value=${vorm}]`, { force: true })
  if (modus === 'combi') await p.selectOption('#plan-form [name=ferrataKeuze]', ferrataKeuze)
  await p.selectOption('#plan-form [name=toppen]', toppen)
  await p.setChecked('#plan-form [name=asfaltMijden]', asfalt)
  await p.click('#plan-form button[type=submit]')
  await p.waitForFunction(() => window.__huttenkaart.voorstellen && !document.querySelector('#plan-form button[disabled]'), null, { timeout: 120_000 })
  return p.evaluate(() => window.__huttenkaart.voorstellen)
}

async function kiesEerste(p) {
  await p.click('[data-actie="voorstel"][data-i="0"]')
  await p.waitForFunction(() => window.__huttenkaart.berekend, null, { timeout: 120_000 })
  return p.evaluate(() => window.__huttenkaart.berekend)
}

async function scenario(p, s) {
  console.log(`\n${s.naam} (${s.dagen} dagen, ${s.modus}, ${s.vorm})`)
  const r = await genereer(p, s)
  assert.ok(r.tochten.length >= 1, `geen voorstel: ${r.opmerking}`)
  stap(`${r.tochten.length} voorstellen, ${r.starts.length} gerangschikte startpunten`)
  assert.ok(['parkeer', 'ov', 'lift'].includes(r.tochten[0].plan.start.soort), 'start is geen toegangspunt')
  stap(`start bij een toegangspunt: ${r.tochten[0].plan.start.naam} (${r.tochten[0].plan.start.soort})`)
  await p.screenshot({ path: `${UIT}/${s.id}-voorstellen.png` })
  if (s.werkwijze) await voorstelWerkwijze(p, r)
  const b = await kiesEerste(p)
  const goed = b.etappes.filter((e) => e.stats)
  assert.equal(goed.length, s.dagen, 'niet alle etappes uitgerekend')
  stap(`${goed.length} etappes uitgerekend: ${goed.map((e) => `${e.stats.uren.toFixed(1)} u`).join(', ')}`)
  for (const e of goed) {
    if (s.modus === 'wandel') assert.equal(e.stats.ferrataM, 0, 'wandelvariant loopt over een ferrata')
    if (e.stats.maxFerrata != null) assert.ok(e.stats.maxFerrata <= Number(s.maxFerrata || 3), `graad ${e.stats.maxFerrata} boven limiet`)
    assert.ok(e.profiel?.length > 5, 'geen hoogteprofiel')
  }
  stap(s.modus === 'wandel' ? 'wandelvariant: geen meter ferrata' : `alle ferrata's binnen graad ${s.maxFerrata === '3' ? 'C' : s.maxFerrata}`)
  const doorgang = goed.flatMap((e) => e.doorgang || [])
  if (s.modus !== 'wandel') {
    assert.ok(doorgang.length >= 1, 'geen doorgang-ferrata')
    // De route loopt echt over de ferrata: meters ferrata in de etappe ≈ meters van de doorgang-stukken
    for (const e of goed) {
      const m = (e.doorgang || []).reduce((t, d) => t + d.m, 0)
      if (e.stats.ferrataM > 0) assert.ok(Math.abs(m - e.stats.ferrataM) < Math.max(60, e.stats.ferrataM * 0.1), 'doorgang klopt niet met ferrata-meters')
    }
    stap(`doorgang: ${doorgang.map((d) => `${d.ferrata?.naam || d.naam || 'naamloos'} ${d.label} (${Math.round(d.m)} m over de ferrata)`).join('; ')}`)
    const extra = b.nachten.flatMap((n) => n.extra || [])
    stap(`extra vanuit hutten: ${extra.length ? extra.map((x) => x.naam).join(', ') : 'geen (komt voor)'}`)
  }
  const lunch = goed.filter((e) => e.lunch?.length).length
  stap(`lunch onderweg op ${lunch} van ${goed.length} dagen`)
  // Dagplanning links, etappe rechts
  await p.click('[data-actie="etappe"][data-i="0"]')
  await p.waitForSelector('#rechts:not([hidden]) svg.profiel')
  stap('etappe-detail met hoogteprofiel rechts')
  await p.screenshot({ path: `${UIT}/${s.id}-tocht.png` })
  if (s.werkwijze) await dagWerkwijze(p, s)
  // Hut met boekingsinfo
  await p.click('.nacht >> nth=0')
  await p.waitForSelector('#rechts-inhoud >> text=Boeken')
  stap('hutkaart met boeken en ledenkorting')
  if (s.werkwijze) await planAanpassen(p, s)
  // Boekingslijst
  await p.click('[data-actie="boekingen"]')
  await p.waitForSelector('#dialoog:not([hidden]) table')
  const rijen = await p.locator('#dialoog table tr').count()
  assert.equal(rijen - 1, s.dagen - 1)
  stap(`boekingslijst met tijdlijn: ${rijen - 1} nachten`)
  await p.click('#dialoog-dicht')
  // Kosten
  await p.click('[data-actie="kosten"]')
  await p.waitForSelector('#dialoog:not([hidden]) >> text=Totaal per persoon')
  const totaal = await p.locator('#dialoog th.getal').innerText()
  stap(`kostenraming: ${totaal} p.p. (schatting)`)
  await p.click('#dialoog-dicht')
  // Opslaan
  await p.click('[data-actie="bewaar"]')
  stap('opgeslagen')
  // Terugweg bij lineair
  if (s.vorm === 'lineair' && OV) {
    await p.click('[data-actie="terugweg"]')
    await p.waitForFunction(() => !document.querySelector('#links-inhoud')?.innerText.includes('Ov-verbinding zoeken'), null, { timeout: 60_000 })
    const tekst = await p.locator('#links-inhoud').innerText()
    assert.ok(/Taxi-indicatie/.test(tekst))
    stap(`terugweg: ${/min, \d+ overstap/.test(tekst) ? 'ov-verbinding gevonden' : 'geen ov gevonden'} + taxi-indicatie`)
  }
  // GPX
  await p.click('[data-actie="gpx"]')
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-actie="gpx-dag"][data-dag="all"]')])
  const gpxPad = `${UIT}/${s.id}.gpx`
  await dl.saveAs(gpxPad)
  const [dl1] = await Promise.all([p.waitForEvent('download'), p.click('[data-actie="gpx-dag"][data-dag="0"]')])
  await dl1.saveAs(`${UIT}/${s.id}-dag1.gpx`)
  await p.click('#dialoog-dicht')
  stap('GPX hele tocht en per dag')
  // PDF-gids
  const [venster] = await Promise.all([p.context().waitForEvent('page'), p.click('[data-actie="gids"]')])
  await venster.waitForLoadState('load')
  await venster.waitForTimeout(2500)
  const titels = await venster.locator('h2').allInnerTexts()
  assert.ok(titels.some((t) => /Boekingslijst/.test(t)) && titels.filter((t) => /^Dag /.test(t)).length === s.dagen)
  await venster.pdf({ path: `${UIT}/${s.id}-gids.pdf`, format: 'A4' })
  await venster.close()
  stap(`PDF-gids: ${titels.length} hoofdstukken`)
  verslag[s.id] = { start: r.tochten[0].plan.start, hutten: r.tochten[0].hutNamen, dagen: goed.map((e) => ({ van: e.van.naam, naar: e.naar.naam, uren: +e.stats.uren.toFixed(2), km: +(e.stats.afstand / 1000).toFixed(1), op: e.stats.op, af: e.stats.af, top: e.stats.hoogste, ferrata: (e.doorgang || []).map((d) => `${d.ferrata?.naam || d.naam} ${d.label}`), lunch: (e.lunch || []).map((l) => l.naam) })) }
}

// ---- Werkwijze op de pc: voorstellen bekijken, bladeren, vergelijken, dagen doorlopen, plan aanpassen ----
const wachtBerekend = (p) => p.waitForFunction(() => window.__huttenkaart.berekend, null, { timeout: 120_000 })

async function voorstelWerkwijze(p, r) {
  assert.equal(await p.locator('#plan-form').count(), 0, 'formulier blijft open na zoeken')
  assert.ok(await p.locator('.criteria').isVisible(), 'geen samenvatting van de zoekvraag')
  assert.equal(await p.locator('.voorstel').count(), r.tochten.length)
  stap('na zoeken: samenvatting van de zoekvraag en de voorstellen, formulier dicht')
  await p.click('.voorstel >> nth=0', { position: { x: 200, y: 70 } })
  await p.waitForFunction(() => window.__huttenkaart.voorstelActief === 0)
  assert.ok(await p.locator('.voorstel--actief >> text=Waarom deze tocht').isVisible())
  if (r.tochten.length > 1) {
    await p.keyboard.press('ArrowRight')
    await p.waitForFunction(() => window.__huttenkaart.voorstelActief === 1)
    await p.keyboard.press('ArrowLeft')
    await p.waitForFunction(() => window.__huttenkaart.voorstelActief === 0)
    stap('voorstel aanklikken klapt het uit en benadrukt het op de kaart; ← → bladert')
    await p.click('[data-actie="vergelijk-voorstellen"]')
    await p.waitForSelector('#dialoog:not([hidden]) table.vergelijk')
    assert.equal(await p.locator('#dialoog [data-actie="voorstel"]').count(), r.tochten.length)
    await p.click('#dialoog-dicht')
    stap('voorstellen naast elkaar, met per kolom een kies-knop')
  }
  await p.click('[data-actie="wijzig-criteria"]')
  await p.waitForSelector('#plan-form')
  await p.click('#plan-form [data-actie="naar-voorstellen"]')
  await p.waitForSelector('.voorstel')
  stap('zoekvraag wijzigen en zonder opnieuw zoeken terug naar de voorstellen')
}

async function dagWerkwijze(p, s) {
  await p.keyboard.press('ArrowRight')
  await p.waitForFunction(() => window.__huttenkaart.detail?.i === 1)
  await p.click('#rechts-volgende')
  await p.waitForFunction(() => window.__huttenkaart.detail?.i === 2)
  await p.click('#rechts-vorige')
  await p.waitForFunction(() => window.__huttenkaart.detail?.i === 1)
  await p.keyboard.press(String(s.dagen))
  await p.waitForFunction((n) => window.__huttenkaart.detail?.i === n - 1, s.dagen)
  assert.ok(await p.locator('.blok--actief').isVisible(), 'actieve dag niet in beeld')
  stap('dagen doorlopen met ← →, de knoppen in de detailkop en cijfertoetsen')
  // Vanuit dag 1 naar de hut van die nacht, en dan met → naar de volgende nacht
  await p.keyboard.press('1')
  await p.waitForFunction(() => window.__huttenkaart.detail?.i === 0)
  await p.click('#rechts-inhoud [data-actie="hut"]')
  await p.waitForFunction(() => window.__huttenkaart.detail?.soort === 'hut')
  const nacht2 = await p.evaluate(() => window.__huttenkaart.huidig.plan.huts[1])
  await p.keyboard.press('ArrowRight')
  await p.waitForFunction((id) => window.__huttenkaart.detail?.id === id, nacht2)
  stap('van een etappe naar de hut van die nacht, en met → naar de volgende nacht')
  await p.click('[data-actie="naar-voorstellen"]')
  await p.waitForSelector('.voorstel')
  await p.click('[data-tab="tocht"]')
  await p.waitForSelector('[data-actie="etappe"]')
  stap('van de tocht terug naar de voorstellen en weer terug, zonder opnieuw te rekenen')
}

async function planAanpassen(p, s) {
  const voor = await p.evaluate(() => [...window.__huttenkaart.huidig.plan.huts])
  // Een bemande hut die niet in de tocht zit, vlak bij een van de nachten
  const id = await p.evaluate(() => {
    const H = window.__huttenkaart
    const ids = H.huidig.plan.huts
    let best = null
    for (const n of ids.map((x) => H.D.hutMap.get(x))) for (const h of H.D.hutten) {
      if (ids.includes(h.id) || !h.bemand) continue
      const d = Math.hypot((h.lon - n.lon) * 76, (h.lat - n.lat) * 111)
      if (d > 0.3 && (!best || d < best.d)) best = { id: h.id, d }
    }
    return best.id
  })
  await p.evaluate((x) => window.__huttenkaart.toonHut(x), id)
  await p.click('[data-actie="hut-vervang"] >> nth=0')
  await wachtBerekend(p)
  const na = await p.evaluate(() => window.__huttenkaart.huidig.plan.huts)
  assert.equal(na.length, voor.length)
  assert.ok(na.includes(id), 'hut niet in het plan na vervangen')
  assert.equal((await p.evaluate(() => window.__huttenkaart.berekend.etappes)).filter((e) => e.stats).length, s.dagen)
  await p.click('#toast button')
  await wachtBerekend(p)
  assert.deepEqual(await p.evaluate(() => window.__huttenkaart.huidig.plan.huts), voor)
  stap('nacht vervangen door een hut van de kaart, route opnieuw uitgerekend, en ongedaan gemaakt')
  await p.evaluate((x) => window.__huttenkaart.toonHut(x), id)
  if (await p.locator('[data-actie="hut-in"]').count()) {
    await p.click('[data-actie="hut-in"]')
    await wachtBerekend(p)
    assert.equal((await p.evaluate(() => window.__huttenkaart.huidig.plan.huts)).length, voor.length + 1)
    await p.click('#toast button')
    await wachtBerekend(p)
    assert.deepEqual(await p.evaluate(() => window.__huttenkaart.huidig.plan.huts), voor)
    stap('extra nacht ingevoegd op de plek met de kleinste omweg, en ongedaan gemaakt')
  }
  await p.click('.nacht >> nth=0')
  await p.waitForSelector('#rechts-inhoud >> text=Boeken')
}

const p = await nieuwePagina()
// Lege staten met een vervolgstap (vóór er iets is opgeslagen)
await p.click('[data-tab="tocht"]')
assert.ok(await p.locator('#links-inhoud >> text=Nog geen tocht open').isVisible())
await p.click('#links-inhoud [data-tab="plan"]')
await p.waitForSelector('#plan-form')
await p.click('[data-tab="tochten"]')
assert.ok(await p.locator('#links-inhoud [data-tab="plan"]').isVisible())
stap('lege staten van Tocht en Mijn tochten wijzen naar Tochten zoeken')
// Gebieden kiezen: per land filteren, cijfers per gebied, klikken op de kaart
await p.click('[data-tab="plan"]')
await p.selectOption('#plan-form [name=land]', 'AT')
const opties = await p.locator('#plan-form [name=regio] option').allInnerTexts()
assert.ok(opties.length >= 5 && opties.every((t) => !/Rosengarten|Brenta|Mont Blanc/.test(t)), `regio's na filter Oostenrijk: ${opties.join(', ')}`)
await p.waitForSelector('.regio-info')
const punt = await p.evaluate(() => { const m = window.__huttenkaart.kaart.map; const q = m.latLngToContainerPoint([47.48, 13.64]); const r = document.querySelector('#kaart').getBoundingClientRect(); return [r.left + q.x, r.top + q.y + 25] })
await p.mouse.click(punt[0], punt[1])
await p.waitForFunction(() => window.__huttenkaart.S.apparaat.opties.regio === 'dachstein')
const info = await p.locator('.regio-info').innerText()
assert.match(info, /\d+ bemande hutten[\s\S]*\d+ via ferrata/)
await p.check('#plan-form [name=regioKleur][value=toppen]', { force: true })
await p.waitForFunction(() => /\d+ toppen/.test(document.querySelector('.regio-info')?.innerText || ''), null, { timeout: 60_000 })
stap(`gebied kiezen: filter Oostenrijk (${opties.length} regio's), klik op de Dachstein op de kaart → ${info.split('\n')[0]}; kleuren op toppen`)
await p.selectOption('#plan-form [name=land]', '')
const SCENARIO = [
  { id: 'rosengarten', naam: 'Rosengarten', regio: 'rosengarten', dagen: 5, modus: 'combi', maxFerrata: '3', vorm: 'lus', werkwijze: true },
  { id: 'rosengarten-lineair', naam: 'Rosengarten lineair', regio: 'rosengarten', dagen: 4, modus: 'combi', maxFerrata: '3', vorm: 'lineair' },
  { id: 'rosengarten-wandel', naam: 'Rosengarten wandelvariant', regio: 'rosengarten', dagen: 5, modus: 'wandel', vorm: 'lus' },
  { id: 'dachstein', naam: 'Dachstein', regio: 'dachstein', dagen: 4, modus: 'combi', maxFerrata: '3', vorm: 'lus' },
  { id: 'dachstein-lineair', naam: 'Dachstein lineair', regio: 'dachstein', dagen: 5, modus: 'combi', maxFerrata: '3', vorm: 'lineair' },
]
const alleen = process.env.ALLEEN
for (const s of SCENARIO) if (!alleen || s.id.startsWith(alleen)) await scenario(p, s)

// Ferrata-keuze, toppen als omweg en asfalt mijden
if (!alleen || 'opties'.startsWith(alleen) || alleen === 'rosengarten') {
  console.log('\nFerrata-keuze, toppen en asfalt')
  const r = await genereer(p, { regio: 'rosengarten', dagen: 4, ferrataKeuze: '2', toppen: '1', asfalt: true })
  assert.ok(r.tochten.length >= 1, r.opmerking)
  for (const t of r.tochten) assert.ok(t.etappes.filter((e) => e.stats.ferrataM >= 120).length >= 2, 'minder dan 2 ferrata-dagen')
  assert.match(await p.locator('.criteria').innerText(), /≥ 2 ferrata-dagen.*1 top.*asfalt mijden/s)
  stap('"minstens 2 ferrata-dagen": elk voorstel heeft er ≥ 2; zoekvraag toont ferrata, toppen en asfalt')
  await p.click('[data-actie="voorstel"][data-i="0"]')
  await p.waitForSelector('#toast:not([hidden])', { timeout: 120_000 })
  const melding = await p.locator('#toast').innerText()
  await p.waitForFunction(() => window.__huttenkaart.berekend, null, { timeout: 120_000 })
  if (/meegenomen/.test(melding)) {
    const vias = await p.evaluate(() => Object.values(window.__huttenkaart.huidig.plan.vias || {}).flat().length)
    assert.ok(vias >= 1)
    stap(`toppen automatisch: ${melding.replace('Ongedaan maken', '').trim()}`)
    await p.click('#toast button')
    await p.waitForFunction(() => window.__huttenkaart.berekend, null, { timeout: 120_000 })
    stap('automatische top ongedaan gemaakt')
  } else stap(`toppen automatisch: ${melding} (komt voor)`)
  const dag = await p.evaluate(() => window.__huttenkaart.berekend.etappes.findIndex((e) => e.toppen?.some((t) => t.via)))
  if (dag >= 0) {
    await p.evaluate((i) => window.__huttenkaart.toonEtappe(i), dag)
    await p.click('#rechts-inhoud [data-actie="top-mee"] >> nth=0')
    await p.waitForFunction(() => window.__huttenkaart.berekend, null, { timeout: 120_000 })
    await p.waitForSelector('#rechts-inhoud [data-actie="top-uit"]')
    stap(`top meegenomen op dag ${dag + 1} via de knop; detail toont "in je tocht"`)
    await p.click('#rechts-inhoud [data-actie="top-uit"] >> nth=0')
    await p.waitForFunction(() => window.__huttenkaart.berekend, null, { timeout: 120_000 })
    await p.waitForSelector('#rechts-inhoud [data-actie="top-mee"]')
    stap('en weer weggelaten')
  }
  const p2 = await genereer(p, { regio: 'rosengarten', dagen: 4, ferrataKeuze: 'nodig', toppen: '0' })
  assert.ok(p2.tochten.length >= 1, p2.opmerking)
  stap(`"alleen als het niet anders kan": ${p2.tochten.length} voorstellen, ferrata-dagen ${p2.tochten.map((t) => t.etappes.filter((e) => e.stats.ferrataM >= 120).length).join('/')}`)
  await p.click('[data-actie="wijzig-criteria"]')
  await p.selectOption('#plan-form [name=toppen]', '0')
  await p.selectOption('#plan-form [name=ferrataKeuze]', '1')
  await p.click('#plan-form [data-actie="naar-voorstellen"]')
}

// Bewaren na herladen + vergelijken
console.log('\nOpslag en vergelijken')
await p.reload()
await p.waitForSelector('body[data-klaar="1"]')
await p.click('[data-tab="tochten"]')
const n = await p.locator('[data-actie="open"]').count()
assert.ok(n >= 2)
stap(`${n} tochten bewaard na herladen`)
await p.locator('[data-actie="kies-vergelijk"]').nth(0).check()
await p.locator('[data-actie="kies-vergelijk"]').nth(1).check()
await p.click('[data-actie="vergelijk"]')
await p.waitForSelector('#dialoog:not([hidden]) table.vergelijk', { timeout: 120_000 })
stap('twee tochten naast elkaar vergeleken')
await p.screenshot({ path: `${UIT}/vergelijk.png` })
await p.click('#dialoog-dicht')
// Lagen
await p.click('#lagen-knop')
for (const l of ['toppen', 'liften', 'ov', 'gletsjers', 'eten', 'netwerk']) await p.check(`[data-laag="${l}"]`)
stap('alle lagen aan te zetten')
// Eigen graad voor een ferrata zonder OSM-graad
const fid = await p.evaluate(() => window.__huttenkaart.D.ferratas.find((f) => f.rang == null && f.sleutel && f.inGraaf).i)
await p.evaluate((i) => window.__huttenkaart.toonFerrata(i), fid)
await p.selectOption('#eigen-graad', '2')
await p.waitForFunction(() => Object.keys(window.__huttenkaart.S.apparaat.graden).length === 1)
await p.reload()
await p.waitForSelector('body[data-klaar="1"]')
assert.equal(await p.evaluate(() => Object.values(window.__huttenkaart.S.apparaat.graden)[0]), 2)
await p.evaluate((i) => window.__huttenkaart.toonFerrata(i), fid)
await p.selectOption('#eigen-graad', '')
assert.equal(await p.evaluate(() => Object.keys(window.__huttenkaart.S.apparaat.graden).length), 0)
stap('eigen ferrata-graad instellen, bewaard na herladen, en terugzetten')
assert.deepEqual(p.fouten, [], `consolefouten: ${p.fouten.join(' | ')}`)
stap('geen consolefouten op pc')

// Telefoon
console.log('\nTelefoon')
const t = await nieuwePagina({ width: 390, height: 844 })
await t.click('[data-tab="tochten"]')
await t.screenshot({ path: `${UIT}/telefoon.png` })
assert.deepEqual(t.fouten, [])
stap('telefoonscherm laadt zonder fouten')

await writeFile(`${UIT}/verslag.json`, JSON.stringify(verslag, null, 1))
await browser.close()
console.log(`\n${geslaagd} controles geslaagd. Uitvoer in ${UIT}/`)
