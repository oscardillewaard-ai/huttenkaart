// Schermafdruk van de lokale app (ontwikkelhulp). node tools/dev/schermafdruk.mjs <url> <uit.png> [breedte] [hoogte] [wachtMs]
import { chromium } from 'playwright'
const [url, uit, w, h, wacht] = process.argv.slice(2)
const b = await chromium.launch(process.env.CHROMIUM_PAD ? { executablePath: process.env.CHROMIUM_PAD } : {})
const p = await b.newPage({ viewport: { width: +w || 1440, height: +h || 900 } })
const fouten = []
p.on('console', (m) => m.type() === 'error' && fouten.push(m.text()))
p.on('pageerror', (e) => fouten.push(String(e)))
await p.goto(url)
await p.waitForTimeout(+wacht || 4000)
await p.screenshot({ path: uit })
console.log('fouten:', fouten)
await b.close()
