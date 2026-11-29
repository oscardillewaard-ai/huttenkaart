// Lokale server: serveert public/ onder / en /huttenkaart/ (zoals GitHub Pages). node scripts/serve.mjs [poort]
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const ROOT = join(import.meta.dirname, '../public')
const poort = Number(process.argv[2] || process.env.PORT || 8766)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }

createServer(async (req, res) => {
  let pad = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/huttenkaart(\/|$)/, '/')
  if (pad.endsWith('/')) pad += 'index.html'
  const bestand = normalize(join(ROOT, pad))
  if (!bestand.startsWith(ROOT)) { res.writeHead(403).end(); return }
  try {
    if (!(await stat(bestand)).isFile()) throw new Error()
    res.writeHead(200, { 'Content-Type': TYPES[extname(bestand)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
    res.end(await readFile(bestand))
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('niet gevonden')
  }
}).listen(poort, () => console.log(`http://localhost:${poort}/huttenkaart/`))
