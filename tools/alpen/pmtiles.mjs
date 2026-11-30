// Stap 8 van de Alpen-pipeline: vectortegels als PMTiles (v3) voor de release.
//   node tools/alpen/pmtiles.mjs [uit.pmtiles]
// Eigen, afhankelijkheidsvrije schrijver: Mapbox Vector Tiles (MVT 2.1, protobuf) per tegel, gzip, en een PMTiles-v3-
// archief met Hilbert-tegelnummers en (zo nodig) bladmappen. Lagen: hutten (punt), ferratas (lijn, graad), gletsjers
// (vlak), netwerk (lijn, profiel ferrata-c), liften (lijn), zoom 6–14.
// Afwijking van het onderzoek: alle wandelpaden zitten NIET in de PMTiles; die staan al in de graaftegels (t/) die
// de app per gebied laadt, en zouden het archief met ~500 MB vergroten.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { F_ONBEKEND, rangVanCode } from '../../public/js/graad.js'
import { UIT } from './gemeen.mjs'

const EXTENT = 4096
const BUFFER = 64
const MINZ = 6
const MAXZ = 14

// ---------------- protobuf ----------------
class Pbf {
  constructor() { this.b = [] }
  varint(v) { v = Math.floor(v); while (v > 127) { this.b.push((v & 127) | 128); v = Math.floor(v / 128) } this.b.push(v) }
  sleutel(veld, type) { this.varint((veld << 3) | type) }
  bytes(veld, bytes) { this.sleutel(veld, 2); this.varint(bytes.length); for (const x of bytes) this.b.push(x) }
  tekst(veld, s) { this.bytes(veld, [...Buffer.from(String(s), 'utf8')]) }
  uint(veld, v) { this.sleutel(veld, 0); this.varint(v) }
  packed(veld, lijst) { const p = new Pbf(); for (const v of lijst) p.varint(v); this.bytes(veld, p.b) }
  double(veld, v) { this.sleutel(veld, 1); const d = Buffer.alloc(8); d.writeDoubleLE(v); for (const x of d) this.b.push(x) }
}
const zz = (n) => (n << 1) ^ (n >> 31)

function waardeBytes(v) {
  const p = new Pbf()
  if (typeof v === 'string') p.tekst(1, v)
  else if (typeof v === 'boolean') p.uint(7, v ? 1 : 0)
  else if (Number.isInteger(v) && v >= 0) p.uint(5, v)
  else p.double(3, v)
  return p.b
}

/** Eén MVT-laag: features = [{type:1|2|3, geom:[[[x,y],…],…], props}] */
function laagBytes(naam, features) {
  const p = new Pbf()
  p.uint(15, 2)
  p.tekst(1, naam)
  const keys = []
  const vals = []
  const kIdx = new Map()
  const vIdx = new Map()
  for (const f of features) {
    const tags = []
    for (const [k, v] of Object.entries(f.props)) {
      if (v == null) continue
      if (!kIdx.has(k)) { kIdx.set(k, keys.length); keys.push(k) }
      const vk = `${typeof v}:${v}`
      if (!vIdx.has(vk)) { vIdx.set(vk, vals.length); vals.push(v) }
      tags.push(kIdx.get(k), vIdx.get(vk))
    }
    const geom = []
    let cx = 0
    let cy = 0
    for (const ring of f.geom) {
      if (f.type === 1) {
        geom.push((1 & 7) | (ring.length << 3))
        for (const [x, y] of ring) { geom.push(zz(x - cx), zz(y - cy)); cx = x; cy = y }
        continue
      }
      geom.push((1 & 7) | (1 << 3), zz(ring[0][0] - cx), zz(ring[0][1] - cy))
      cx = ring[0][0]; cy = ring[0][1]
      const rest = f.type === 3 ? ring.slice(1, -1) : ring.slice(1)
      geom.push((2 & 7) | (rest.length << 3))
      for (const [x, y] of rest) { geom.push(zz(x - cx), zz(y - cy)); cx = x; cy = y }
      if (f.type === 3) geom.push(7 & 7 | (1 << 3))
    }
    const fp = new Pbf()
    fp.packed(2, tags)
    fp.uint(3, f.type)
    fp.packed(4, geom)
    p.bytes(2, fp.b)
  }
  for (const k of keys) p.tekst(3, k)
  for (const v of vals) p.bytes(4, waardeBytes(v))
  p.uint(5, EXTENT)
  return p.b
}

// ---------------- projectie en vereenvoudiging ----------------
const wx = (lon, z) => ((lon + 180) / 360) * 2 ** z * EXTENT
const wy = (lat, z) => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z * EXTENT }

function dp(pts, tol) {
  if (pts.length < 3) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const st = [[0, pts.length - 1]]
  while (st.length) {
    const [i, j] = st.pop()
    const [ax, ay] = pts[i]
    const [bx, by] = pts[j]
    const dx = bx - ax
    const dy = by - ay
    const l2 = dx * dx + dy * dy
    let max = 0
    let mi = -1
    for (let k = i + 1; k < j; k++) {
      const t = l2 ? Math.max(0, Math.min(1, ((pts[k][0] - ax) * dx + (pts[k][1] - ay) * dy) / l2)) : 0
      const d = Math.hypot(pts[k][0] - ax - t * dx, pts[k][1] - ay - t * dy)
      if (d > max) { max = d; mi = k }
    }
    if (max > tol && mi > 0) { keep[mi] = 1; st.push([i, mi], [mi, j]) }
  }
  return pts.filter((_, k) => keep[k])
}

// ---------------- Hilbert-tegelnummers (PMTiles v3) ----------------
function tileId(z, x, y) {
  let acc = 0
  for (let i = 0; i < z; i++) acc += 4 ** i
  const n = 2 ** z
  let d = 0
  let rx, ry
  for (let s = n / 2; s >= 1; s /= 2) {
    rx = (x & s) > 0 ? 1 : 0
    ry = (y & s) > 0 ? 1 : 0
    d += s * s * ((3 * rx) ^ ry)
    if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y } [x, y] = [y, x] }
  }
  return acc + d
}
export { tileId }

function mapBytes(entries) {
  const p = new Pbf()
  p.varint(entries.length)
  let laatste = 0
  for (const e of entries) { p.varint(e.id - laatste); laatste = e.id }
  for (const e of entries) p.varint(e.run)
  for (const e of entries) p.varint(e.len)
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]
    if (i > 0 && e.off === entries[i - 1].off + entries[i - 1].len) p.varint(0)
    else p.varint(e.off + 1)
  }
  return gzipSync(Buffer.from(p.b))
}

// ---------------- features verzamelen ----------------
async function features() {
  const lagen = { hutten: [], ferratas: [], gletsjers: [], netwerk: [], liften: [] }
  const hutten = JSON.parse(await readFile(join(UIT, 'hutten.json'), 'utf8')).hutten
  for (const h of hutten) lagen.hutten.push({ type: 1, minz: h.bemand ? 6 : 9, pts: [[h.lon, h.lat]], props: { id: h.id, naam: h.naam, hoogte: h.hoogte ?? undefined, club: h.club ?? undefined, bemand: !!h.bemand } })
  const liften = JSON.parse(await readFile(join(UIT, 'liften.json'), 'utf8')).liften
  for (const l of liften) lagen.liften.push({ type: 2, minz: 10, pts: [l.dal, l.berg], props: { naam: l.naam ?? undefined, soort: l.soort } })
  for (const f of await readdir(join(UIT, 't'))) {
    const t = JSON.parse(await readFile(join(UIT, 't', f), 'utf8'))
    const nx = []; const ny = []
    let x = 0; let y = 0
    for (let i = 0; i < t.nodes.dx.length; i++) { x += t.nodes.dx[i]; y += t.nodes.dy[i]; nx.push(x / 1e7); ny.push(y / 1e7) }
    const E = t.edges
    let px = 0; let py = 0
    const gx = []; const gy = []
    for (let i = 0; i < E.gx.length; i++) { px += E.gx[i]; py += E.gy[i]; gx.push(px / 1e5); gy.push(py / 1e5) }
    for (let e = 0; e < E.a.length; e++) {
      if (!E.f[e]) continue
      const pts = [[nx[E.a[e]], ny[E.a[e]]]]
      for (let i = E.gs[e]; i < E.gs[e + 1]; i++) pts.push([gx[i], gy[i]])
      pts.push([nx[E.b[e]], ny[E.b[e]]])
      const rang = E.f[e] === F_ONBEKEND ? null : rangVanCode(E.f[e])
      lagen.ferratas.push({ type: 2, minz: 10, pts, props: { naam: t.namen[E.n[e]] || undefined, rang: rang ?? undefined, onbekend: rang == null, fid: E.fr[e] ? E.fr[e] - 1 : undefined } })
    }
  }
  const ferr = JSON.parse(await readFile(join(UIT, 'ferratas.json'), 'utf8')).ferratas
  for (const f of ferr) if (f.instap) lagen.ferratas.push({ type: 1, minz: 6, maxz: 9, pts: [[f.instap[0], f.instap[1]]], props: { naam: f.naam ?? undefined, rang: f.rang ?? undefined, onbekend: f.rang == null, fid: f.i } })
  for (const f of await readdir(join(UIT, 'p'))) {
    const p = JSON.parse(await readFile(join(UIT, 'p', f), 'utf8'))
    for (const g of p.gletsjers || []) lagen.gletsjers.push({ type: 3, minz: 9, pts: g.r, props: { naam: g.naam ?? undefined } })
  }
  const nk = join(UIT, 'nk', 'ferrata-c')
  if (existsSync(nk)) for (const f of await readdir(nk)) for (const v of JSON.parse(await readFile(join(nk, f), 'utf8')).verbindingen) lagen.netwerk.push({ type: 2, minz: 9, pts: v.lijn, props: { a: v.a, b: v.b, uren: v.u, km: v.km, op: v.op, af: v.af, sac: v.sac, f: v.f ?? undefined } })
  return lagen
}

async function main() {
  const uit = process.argv[2] || join(UIT, 'alpen.pmtiles')
  const lagen = await features()
  const tegels = new Map() // id → {z,x,y, lagen:{naam:[features]}}
  for (let z = MINZ; z <= MAXZ; z++) {
    const tol = z >= 13 ? 2 : 4
    for (const [naam, lijst] of Object.entries(lagen)) {
      for (const f of lijst) {
        if (z < f.minz || (f.maxz && z > f.maxz)) continue
        let pts = f.pts.map(([lon, lat]) => [wx(lon, z), wy(lat, z)])
        if (f.type !== 1) pts = dp(pts, tol)
        if (f.type === 3 && pts.length < 4) continue
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
        for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
        if (f.type === 3 && (x1 - x0) * (y1 - y0) < 16) continue // te klein om te tekenen op deze zoom
        for (let tx = Math.floor((x0 - BUFFER) / EXTENT); tx <= Math.floor((x1 + BUFFER) / EXTENT); tx++) {
          for (let ty = Math.floor((y0 - BUFFER) / EXTENT); ty <= Math.floor((y1 + BUFFER) / EXTENT); ty++) {
            const id = tileId(z, tx, ty)
            let t = tegels.get(id)
            if (!t) tegels.set(id, (t = { z, x: tx, y: ty, lagen: {} }))
            ;(t.lagen[naam] ??= []).push({ type: f.type, props: f.props, geom: [pts.map(([x, y]) => [Math.round(x - tx * EXTENT), Math.round(y - ty * EXTENT)])] })
          }
        }
      }
    }
  }
  // Tegels coderen en in Hilbert-volgorde achter elkaar zetten
  const ids = [...tegels.keys()].sort((a, b) => a - b)
  const delen = []
  const entries = []
  let off = 0
  for (const id of ids) {
    const t = tegels.get(id)
    const p = new Pbf()
    for (const [naam, fs] of Object.entries(t.lagen)) p.bytes(3, laagBytes(naam, fs))
    const data = gzipSync(Buffer.from(p.b))
    delen.push(data)
    entries.push({ id, run: 1, len: data.length, off })
    off += data.length
  }
  const tileData = Buffer.concat(delen)
  // Mappen: root, of root + bladmappen als de root te groot wordt
  let root = mapBytes(entries)
  let leaves = Buffer.alloc(0)
  if (root.length > 16384 - 127) {
    const per = 4096
    const rootEntries = []
    const bladen = []
    let lo = 0
    for (let i = 0; i < entries.length; i += per) {
      const b = mapBytes(entries.slice(i, i + per))
      rootEntries.push({ id: entries[i].id, run: 0, len: b.length, off: lo })
      bladen.push(b)
      lo += b.length
    }
    root = mapBytes(rootEntries)
    leaves = Buffer.concat(bladen)
  }
  const meta = gzipSync(Buffer.from(JSON.stringify({
    name: 'Huttenkaart Alpen', format: 'pbf',
    attribution: '© OpenStreetMap-bijdragers (ODbL); Wikidata (CC0)',
    vector_layers: [
      { id: 'hutten', fields: { id: 'String', naam: 'String', hoogte: 'Number', club: 'String', bemand: 'Boolean' }, minzoom: 6, maxzoom: 14 },
      { id: 'ferratas', fields: { naam: 'String', rang: 'Number', onbekend: 'Boolean', fid: 'Number' }, minzoom: 6, maxzoom: 14 },
      { id: 'gletsjers', fields: { naam: 'String' }, minzoom: 9, maxzoom: 14 },
      { id: 'netwerk', fields: { a: 'String', b: 'String', uren: 'Number', km: 'Number', op: 'Number', af: 'Number', sac: 'Number', f: 'Number' }, minzoom: 9, maxzoom: 14 },
      { id: 'liften', fields: { naam: 'String', soort: 'String' }, minzoom: 10, maxzoom: 14 },
    ],
  })))
  const h = Buffer.alloc(127)
  h.write('PMTiles', 0, 'ascii')
  h.writeUInt8(3, 7)
  const rootOff = 127
  const metaOff = rootOff + root.length
  const leafOff = metaOff + meta.length
  const dataOff = leafOff + leaves.length
  let o = 8
  for (const v of [rootOff, root.length, metaOff, meta.length, leafOff, leaves.length, dataOff, tileData.length, entries.length, entries.length, entries.length]) { h.writeBigUInt64LE(BigInt(v), o); o += 8 }
  h.writeUInt8(1, 96) // clustered
  h.writeUInt8(2, 97) // interne compressie gzip
  h.writeUInt8(2, 98) // tegelcompressie gzip
  h.writeUInt8(1, 99) // mvt
  h.writeUInt8(MINZ, 100)
  h.writeUInt8(MAXZ, 101)
  h.writeInt32LE(5e7, 102); h.writeInt32LE(435e6, 106); h.writeInt32LE(165e6, 110); h.writeInt32LE(483e6, 114)
  h.writeUInt8(8, 118)
  h.writeInt32LE(105e6, 119); h.writeInt32LE(465e6, 123)
  await mkdir(dirname(uit), { recursive: true }) // tmp/release bestaat in de workflow nog niet
  await writeFile(uit, Buffer.concat([h, root, meta, leaves, tileData]))
  console.log(`${uit}: ${entries.length} tegels, ${(dataOff + tileData.length) / 1e6} MB`)
}

if (process.argv[1] === import.meta.filename) await main()
