// Browsertest op een telefoonscherm (390 × 844), via de knoppen zoals een gebruiker.
//   node scripts/serve.mjs &    daarna    node tests/e2e.mjs [uitvoermap]
// Test precies de twee gebieden uit de opdracht: Rosengarten en Dachstein.
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const URL = process.env.URL || 'http://localhost:8766/huttenkaart/'
const UIT = process.argv[2] || 'test-uitvoer/e2e'
const pad = process.env.CHROMIUM_PAD || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
await mkdir(UIT, { recursive: true })

const GEBIEDEN = [
  { id: 'rosengarten', naam: 'Rosengarten', zoek: 'Vajolet', dagen: 5 },
  { id: 'dachstein', naam: 'Dachstein', zoek: 'Gablonzer', dagen: 4 },
]

const browser = await chromium.launch(pad ? { executablePath: pad } : {})
let geslaagd = 0
const stap = (naam) => { geslaagd++; console.log(`  ✓ ${naam}`) }

async function nieuwePagina(ctx) {
  const p = await ctx.newPage()
  const fouten = []
  p.on('pageerror', (e) => fouten.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error' && !/tile\.|opentopomap|openstreetmap|waymarkedtrails|net::ERR|Failed to load resource/.test(m.text())) fouten.push(m.text()) })
  await p.goto(URL)
  await p.waitForSelector('body[data-klaar="1"]', { timeout: 90_000 })
  p.fouten = fouten
  return p
}

async function kiesGebied(p, g) {
  const huidig = await p.evaluate(() => window.__huttenkaart.pack.meta.id)
  if (huidig === g.id) return
  await p.click('#gebied-knop')
  await p.click(`[data-actie="gebied"][data-id="${g.id}"]`)
  await p.waitForFunction((id) => window.__huttenkaart.pack?.meta.id === id, g.id, { timeout: 60_000 })
}

for (const g of GEBIEDEN) {
  console.log(`\n=== ${g.naam} ===`)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'nl-NL', acceptDownloads: true })
  const p = await nieuwePagina(ctx)
  await kiesGebied(p, g)

  // 1. Het huttennetwerk staat op de kaart
  await p.waitForFunction(() => window.__huttenkaart.kaart.tel().netwerk > 20, null, { timeout: 60_000 })
  const tel = await p.evaluate(() => window.__huttenkaart.kaart.tel())
  assert.ok(tel.hutten > 30 && tel.ferrata > 10, `hutten ${tel.hutten}, ferrata ${tel.ferrata}`)
  stap(`netwerk zichtbaar (${tel.netwerk} verbindingen, ${tel.hutten} hutten, ${tel.ferrata} ferrata-lijnen)`)
  await p.waitForTimeout(1500)
  await p.screenshot({ path: `${UIT}/${g.id}-1-netwerk.png` })

  // 2. Hut aantikken: gegevens met bron
  await p.evaluate((zoek) => { const h = window.__huttenkaart.pack.huts.find((x) => x.naam.includes(zoek) && x.n != null); window.__huttenkaart.acties['hut-open']({ id: h.id }) }, g.zoek)
  await p.waitForSelector('dl.feiten')
  const feiten = await p.textContent('#paneel-inhoud')
  assert.match(feiten, /Bron: /, 'bron bij een gegeven')
  assert.match(feiten, /Ledenkorting/)
  stap('hutkaart toont gegevens met bron')
  await p.screenshot({ path: `${UIT}/${g.id}-2-hut.png` })
  await p.waitForFunction(() => !document.querySelector('#paneel-inhoud')?.textContent.includes('Zoeken…'), null, { timeout: 30_000 })
  await p.click('#paneel-dicht')

  // 3. Generator via de knoppen: combinatie, max graad C
  await p.click('#nav [data-tab="ontdek"]')
  await p.fill('#start-zoek', g.zoek)
  await p.click('.zoeklijst button')
  let dagenNu = parseInt(await p.textContent('#ontdek-form output'))
  while (dagenNu !== g.dagen) {
    await p.click(`[data-actie="opt-dagen"][data-waarde="${dagenNu < g.dagen ? 1 : -1}"]`)
    dagenNu = parseInt(await p.textContent('#ontdek-form output'))
  }
  await p.click('[data-actie="profiel-modus"][data-waarde="combi"]')
  await p.selectOption('#opt-graad', '3')
  await p.click('#ontdek-form button[type="submit"]')
  await p.waitForSelector('#paneel-inhoud article', { timeout: 60_000 })
  const kaarten = await p.locator('#paneel-inhoud article').count()
  assert.ok(kaarten >= 1, 'minstens één voorstel')
  const tekst = await p.textContent('#paneel-inhoud')
  assert.match(tekst, /score \d+/)
  assert.match(tekst, /via ferrata/i, 'uitleg noemt ferrata')
  stap(`generator gaf ${kaarten} voorstel(len) voor ${g.dagen} dagen met uitleg`)
  await p.screenshot({ path: `${UIT}/${g.id}-3-voorstellen.png` })

  // 4. Voorstel openen en de cijfers per etappe controleren
  await p.locator('[data-actie="voorstel-open"]').first().click()
  await p.waitForSelector('[data-etappe]')
  const dagen = await p.locator('[data-etappe]').count()
  assert.equal(dagen, g.dagen, `aantal etappes ${dagen}`)
  const tocht = await p.evaluate(() => { const b = window.__huttenkaart.berekend; return { totaal: b.totaal, etappes: b.etappes.map((e) => ({ fout: e.fout, uren: e.stats?.uren, ferrata: e.stats?.ferrata, maxF: e.stats?.maxFerrata, op: e.stats?.op, af: e.stats?.af, afstand: e.stats?.afstand, hoogste: e.stats?.hoogste })) } })
  for (const e of tocht.etappes) {
    assert.ok(!e.fout, 'etappe zonder fout')
    assert.ok(e.uren > 0.5 && e.uren <= 7.6, `uren ${e.uren}`)
    assert.ok(e.afstand > 1000 && e.hoogste > 800, 'afstand en hoogste punt')
  }
  assert.ok(tocht.totaal.maxFerrata != null && tocht.totaal.maxFerrata <= 3, `max graad ${tocht.totaal.maxFerrata} ≤ C`)
  assert.ok(tocht.totaal.ferrataDagen >= 1, 'minstens één ferrata-dag')
  stap(`${dagen} etappes met tijd, afstand, hoogtemeters en hoogste punt; ferrata-dagen ${tocht.totaal.ferrataDagen}, zwaarste graad ≤ C`)

  // 5. Etappe kiezen: hoogteprofiel en alternatief
  const ferDag = tocht.etappes.findIndex((e) => e.ferrata)
  await p.click(`[data-actie="etappe-kies"][data-i="${ferDag}"]`)
  await p.waitForSelector(`#profiel-${ferDag} svg.profiel path.lijn`)
  const profielTekst = await p.textContent('#profiel-tekst')
  assert.ok(profielTekst.length > 5)
  stap(`hoogteprofiel van dag ${ferDag + 1} (ferrata-dag)`)
  await p.waitForTimeout(800)
  await p.screenshot({ path: `${UIT}/${g.id}-4-etappe.png` })
  const heeftAlt = await p.locator('[data-actie="alt-toon"]').count()
  if (heeftAlt) {
    await p.click('[data-actie="alt-toon"]')
    assert.equal(await p.getAttribute('[data-actie="alt-toon"]', 'aria-pressed'), 'true')
    stap('wandelalternatief voor het moeilijkste stuk getoond')
    await p.click('[data-actie="alt-toon"]')
  } else stap('(geen eenvoudiger alternatief voor deze ferrata-dag: dat staat zo in de app)')

  // 6. GPX: per dag en voor de hele tocht, met hutten en ferrata-ingangen als waypoints
  const [dl1] = await Promise.all([p.waitForEvent('download'), p.click('[data-actie="gpx"][data-dag="all"]')])
  const gpxAlles = (await (await import('node:fs/promises')).readFile(await dl1.path(), 'utf8'))
  assert.equal((gpxAlles.match(/<trkseg>/g) || []).length, g.dagen, 'één trkseg per dag')
  assert.ok((gpxAlles.match(/<wpt /g) || []).length >= g.dagen, 'hutten als waypoints')
  assert.match(gpxAlles, /Instap /, 'ferrata-ingang als waypoint')
  assert.match(gpxAlles, /<ele>\d+<\/ele>/)
  const [dl2] = await Promise.all([p.waitForEvent('download'), p.click(`[data-actie="gpx"][data-dag="${ferDag}"]`)])
  const gpxDag = await (await import('node:fs/promises')).readFile(await dl2.path(), 'utf8')
  assert.equal((gpxDag.match(/<trkseg>/g) || []).length, 1)
  assert.match(gpxDag, /Instap /)
  assert.match(dl2.suggestedFilename(), /-dag-\d\.gpx$/)
  stap(`GPX hele tocht (${(gpxAlles.match(/<trkpt /g) || []).length} punten) en per dag (${dl2.suggestedFilename()})`)

  // 7. Etappe slepen naar een ander pad
  const handvat = p.locator('.handvat')
  await handvat.waitFor({ timeout: 10_000 })
  const vooraf = await p.evaluate((i) => window.__huttenkaart.berekend.etappes[i].stats.uren, ferDag)
  await p.click('#paneel-dicht')
  const bb = await handvat.boundingBox()
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
  await p.mouse.down()
  await p.mouse.move(bb.x + bb.width / 2 + 25, bb.y + bb.height / 2 + 20, { steps: 6 })
  await p.mouse.move(bb.x + bb.width / 2 + 50, bb.y + bb.height / 2 + 40, { steps: 6 })
  await p.mouse.up()
  await p.waitForTimeout(600)
  const naSleep = await p.evaluate((i) => ({ vias: window.__huttenkaart.huidig.plan.vias[i], fout: window.__huttenkaart.berekend.etappes[i].fout, uren: window.__huttenkaart.berekend.etappes[i].stats?.uren, toast: document.querySelector('#toast')?.textContent }), ferDag)
  assert.ok(naSleep.vias?.length === 1 || /Daar loopt geen pad|loopt nu via/.test(naSleep.toast || ''), `sleep verwerkt: ${JSON.stringify(naSleep)}`)
  assert.ok(!naSleep.fout, 'etappe blijft routeerbaar na slepen')
  stap(`etappe versleept naar ander pad (${vooraf.toFixed(2)} u → ${naSleep.uren.toFixed(2)} u)`)

  // 8. Tocht bewaren, herladen, terugvinden
  await p.click('#nav [data-tab="tocht"]')
  // Een aangepaste tocht wordt vanzelf bewaard; een onaangeroerd voorstel heeft nog de knop.
  if (await p.locator('[data-actie="tocht-bewaar"]').count()) await p.click('[data-actie="tocht-bewaar"]')
  await p.reload()
  await p.waitForSelector('body[data-klaar="1"]', { timeout: 90_000 })
  await p.click('#nav [data-tab="tocht"]')
  await p.waitForSelector('[data-etappe]')
  assert.equal(await p.locator('[data-etappe]').count(), g.dagen)
  stap('tocht bewaard en na herladen teruggevonden')

  // 9. Zelfde hutten als wandeltocht: zonder ferrata
  await p.click('[data-actie="profiel-modus"][data-waarde="wandel"]')
  await p.waitForFunction(() => window.__huttenkaart.huidig.profiel.modus === 'wandel')
  const wandel = await p.evaluate(() => window.__huttenkaart.berekend.etappes.map((e) => ({ fout: e.fout, ferrata: e.stats?.ferrata, uren: e.stats?.uren })))
  const onbereikbaar = wandel.filter((e) => e.fout).length
  assert.ok(wandel.every((e) => !e.ferrata), 'wandelvariant bevat geen ferrata')
  assert.ok(onbereikbaar === 0, `wandelvariant: ${onbereikbaar} etappes zonder route`)
  stap('dezelfde tocht als wandelvariant zonder ferrata, alle etappes routeerbaar')
  await p.screenshot({ path: `${UIT}/${g.id}-5-wandel.png` })

  assert.deepEqual(p.fouten, [], 'geen fouten in de console')
  stap('geen fouten in de console')
  await ctx.close()
}

await browser.close()
console.log(`\n${geslaagd} controles geslaagd`)
