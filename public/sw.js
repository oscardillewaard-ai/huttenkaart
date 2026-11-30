// Network-first (afspraak van Tarapp): altijd de nieuwste versie ophalen als er internet is,
// en offline terugvallen op de cache. Bij een release: CACHE ophogen, samen met APP_VERSION in
// js/versie.js (tests/versie.test.mjs bewaakt dat).
const CACHE = 'huttenkaart-v6'
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/versie.js', 'js/updates.js', 'js/store.js', 'js/validate.js', 'js/merge.js', 'js/sync.js',
  'js/graaf.js', 'js/graad.js', 'js/tijd.js', 'js/geo.js', 'js/etappe.js', 'js/ontdek.js', 'js/generator.js', 'js/tochtmodel.js',
  'js/rekenkern.js', 'js/rekenaar.js', 'js/werker.js', 'js/kaart.js', 'js/kleuren.js', 'js/gpx.js', 'js/profielgrafiek.js', 'js/schermen.js',
  'js/tegels.js', 'js/data.js', 'js/reis.js', 'js/seizoen.js', 'js/boeking.js', 'js/kosten.js', 'js/terugweg.js', 'js/gids.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'vendor/leaflet.css', 'vendor/leaflet.js',
  'data/regios.json', 'data/boeking.json', 'data/alpen/index.json', 'data/alpen/hutten.json', 'data/alpen/ferratas.json', 'data/alpen/liften.json',
]
// Kaarttegels van de routegraaf en puntbestanden worden pas bewaard als je ze bekijkt; om de gedeelde opslag van
// het domein klein te houden, houden we er hooguit MAX_DATA in een aparte cache (oudste eerst weg).
const DATA_CACHE = 'huttenkaart-data'
const MAX_DATA = 160

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      // Alleen onze eigen oude versies weg: alle apps op dit domein delen één cache-opslag.
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('huttenkaart-') && k !== CACHE && k !== DATA_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  // Alleen de app zelf (ook de gebiedspakketten in data/). Nooit de sync-worker, kaarttegels of andere sites.
  if (new URL(event.request.url).origin !== self.location.origin) return
  event.respondWith(
    (async () => {
      const isData = /\/data\/alpen\/(t|p|nk)\//.test(event.request.url)
      const cache = await caches.open(isData ? DATA_CACHE : CACHE)
      try {
        // no-cache: altijd bij de server navragen (GitHub Pages laat de browser anders tot 10 minuten een oude kopie gebruiken).
        const res = await fetch(event.request, { cache: 'no-cache' })
        if (res.ok) {
          await cache.put(event.request, res.clone())
          if (isData) {
            const sleutels = await cache.keys()
            for (const k of sleutels.slice(0, Math.max(0, sleutels.length - MAX_DATA))) await cache.delete(k)
          }
        }
        return res
      } catch {
        const cached = await cache.match(event.request, { ignoreSearch: true })
        return cached || Response.error()
      }
    })(),
  )
})
