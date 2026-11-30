// Ontwikkelhulp: schermafdrukken van alle schermen en toestanden voor een UI-review.
//   node tools/dev/review-shots.mjs <uitmap>
import { chromium } from 'playwright'
const UIT = process.argv[2]
const URL = 'http://localhost:8766/huttenkaart/'
const b = await chromium.launch(process.env.CHROMIUM_PAD ? { executablePath: process.env.CHROMIUM_PAD } : {})
const log = []
async function pagina(vp, extra = {}) {
  const ctx = await b.newContext({ viewport: vp, locale: 'nl-NL', ...extra })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => log.push(`pageerror ${e.message}`))
  await p.goto(URL)
  await p.waitForSelector('body[data-klaar="1"]', { timeout: 60000 })
  await p.waitForTimeout(1500)
  return p
}
const shot = async (p, naam) => { await p.waitForTimeout(700); await p.screenshot({ path: `${UIT}/${naam}.png` }); log.push(naam) }
async function genereer(p) {
  await p.fill('#plan-form [name=van]', '2027-09-02')
  await p.click('#plan-form button[type=submit]')
  await p.waitForTimeout(400)
  await shot(p, `${p.vp}-laden`)
  await p.waitForFunction(() => window.__huttenkaart.voorstellen && !document.querySelector('#plan-form button[disabled]'), null, { timeout: 120000 })
}
for (const [naam, vp] of [['pc', { width: 1440, height: 900 }], ['tablet', { width: 768, height: 1024 }], ['tel', { width: 375, height: 812 }]]) {
  const p = await pagina(vp)
  p.vp = naam
  await shot(p, `${naam}-1-start`)
  await p.click('[data-tab="tocht"]'); await shot(p, `${naam}-2-tocht-leeg`)
  await p.click('[data-tab="tochten"]'); await shot(p, `${naam}-3-tochten-leeg`)
  await p.click('[data-tab="plan"]')
  await genereer(p)
  await shot(p, `${naam}-4-voorstellen`)
  await p.evaluate(() => document.querySelector('#links').scrollTo(0, 99999)); await shot(p, `${naam}-4b-voorstellen-onder`)
  await p.click('[data-actie="voorstel"][data-i="0"]')
  await p.waitForFunction(() => window.__huttenkaart.berekend, null, { timeout: 120000 })
  await shot(p, `${naam}-5-tocht`)
  await p.evaluate(() => document.querySelector('#links').scrollTo(0, 700)); await shot(p, `${naam}-5b-tocht-dagen`)
  await p.click('[data-actie="etappe"][data-i="1"]'); await shot(p, `${naam}-6-etappe`)
  await p.evaluate(() => document.querySelector('#rechts').scrollTo(0, 800)); await shot(p, `${naam}-6b-etappe-onder`)
  if (await p.isVisible('#rechts')) { const bedekt = await p.evaluate(() => { const r = document.querySelector('#rechts').getBoundingClientRect(); const n = document.querySelector('.nacht').getBoundingClientRect(); return !(n.bottom < r.top || n.top > r.bottom || n.right < r.left || n.left > r.right) }); if (bedekt) { log.push(`${naam}: detailpaneel bedekt de dagplanning`); await p.click('#rechts-dicht') } }
  await p.click('.nacht >> nth=0'); await shot(p, `${naam}-7-hut`)
  if (naam !== 'pc' && await p.isVisible('#rechts')) await p.click('#rechts-dicht')
  await p.click('[data-actie="boekingen"]'); await shot(p, `${naam}-8-boekingslijst`); await p.click('#dialoog-dicht')
  await p.click('[data-actie="kosten"]'); await shot(p, `${naam}-9-kosten`); await p.click('#dialoog-dicht')
  await p.click('#lagen-knop'); await shot(p, `${naam}-10-lagen`); await p.click('#lagen-knop')
  await p.click('#meer-knop'); await shot(p, `${naam}-11-meer`); await p.click('#dialoog-dicht')
  if (naam === 'pc') {
    const fid = await p.evaluate(() => window.__huttenkaart.D.ferratas.find((f) => /Santner/.test(f.naam || '')).i)
    await p.evaluate((i) => window.__huttenkaart.toonFerrata(i), fid); await shot(p, `${naam}-12-ferrata`)
    await p.evaluate(() => window.__huttenkaart.kaart.vlieg(11.635, 46.45, 14)); await p.waitForTimeout(2500); await shot(p, `${naam}-13-kaart-zoom14`)
    // toetsenbord: tab door het formulier
    await p.click('[data-tab="plan"]'); await p.keyboard.press('Tab'); for (let i = 0; i < 6; i++) await p.keyboard.press('Tab'); await shot(p, `${naam}-14-focus`)
  }
  await p.context().close()
}
// fout/offline: genereren zonder netwerk na laden
{
  const p = await pagina({ width: 1440, height: 900 })
  await p.context().setOffline(true)
  await p.selectOption('#plan-form [name=regio]', 'julisch')
  await p.click('#plan-form button[type=submit]')
  await p.waitForFunction(() => window.__huttenkaart.voorstellen, null, { timeout: 120000 }).catch(() => {})
  await shot(p, 'pc-15-offline-of-leeg')
  await p.context().close()
}
// donkere modus (systeemvoorkeur)
{
  const p = await pagina({ width: 1440, height: 900 }, { colorScheme: 'dark' })
  await shot(p, 'pc-16-donker')
  await p.context().close()
}
console.log(log.join('\n'))
await b.close()
