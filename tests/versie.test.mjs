// Release-ritueel (afspraak van Tarapp): APP_VERSION, CACHE in sw.js en de bovenste CHANGELOG-regel horen gelijk te zijn.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { APP_VERSION, CHANGELOG } from '../public/js/versie.js'

const PUB = join(import.meta.dirname, '../public')
const sw = readFileSync(join(PUB, 'sw.js'), 'utf8')

test('APP_VERSION, CACHE en CHANGELOG lopen gelijk', () => {
  assert.equal(sw.match(/const CACHE = 'huttenkaart-v(\d+)'/)?.[1], String(APP_VERSION))
  assert.equal(CHANGELOG[0].v, APP_VERSION)
  assert.ok(CHANGELOG.every((c, i) => i === 0 || CHANGELOG[i - 1].v > c.v), 'nieuwste bovenaan')
})

test('alles in de SHELL bestaat, en elke js-module staat erin', () => {
  const shell = [...sw.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((p) => /\.(js|css|html|png|json|webmanifest)$/.test(p))
  for (const p of shell) assert.ok(existsSync(join(PUB, p)), `${p} ontbreekt`)
  for (const f of ['app', 'kaart', 'graaf', 'etappe', 'generator', 'schermen', 'store', 'sync', 'werker']) assert.ok(shell.includes(`js/${f}.js`), `${f}.js niet in SHELL`)
})

test('service worker volgt de afspraken: network-first, no-cache, alleen eigen origin en eigen caches', () => {
  assert.match(sw, /cache: 'no-cache'/)
  assert.match(sw, /self\.location\.origin/)
  assert.match(sw, /startsWith\('huttenkaart-'\)/)
  assert.match(sw, /skipWaiting/)
  assert.match(sw, /clients\.claim/)
})

test('manifest en iPhone-meta voor installeren', () => {
  const m = JSON.parse(readFileSync(join(PUB, 'manifest.webmanifest'), 'utf8'))
  assert.equal(m.display, 'standalone')
  assert.ok(m.icons.some((i) => i.sizes === '512x512'))
  const html = readFileSync(join(PUB, 'index.html'), 'utf8')
  for (const t of ['apple-mobile-web-app-capable', 'apple-touch-icon', 'viewport-fit=cover']) assert.ok(html.includes(t), t)
  assert.match(readFileSync(join(PUB, 'styles.css'), 'utf8'), /overscroll-behavior-y: none/)
})
