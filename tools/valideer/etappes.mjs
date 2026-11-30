// Validatie: bouwt gepubliceerde etappes van bestaande huttentochten na (tests/referenties/etappes.json) en vergelijkt
// afstand, hoogtemeters en tijd met de spreiding van de bronnen.
//   node tools/valideer/etappes.mjs [--md docs/VALIDATIE-etappes.md] [--json uit.json]
// Oordeel per maat: binnen [min − marge, max + marge] van de bronnen = ok. Marge: km 20 %, hoogtemeters
// max(150 m, 25 %), tijd 30 % (bronnen rekenen met verschillende formules en soms met pauzes).
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AlpenData, bboxRond } from '../../public/js/data.js'
import { STANDAARD_PROFIEL } from '../../public/js/graaf.js'
import { boogToegestaan, padStats, routeVia } from '../../public/js/etappe.js'
import { afstand } from '../../public/js/geo.js'
import { ferrataLabel } from '../../public/js/graad.js'

const ROOT = join(import.meta.dirname, '../..')
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null }

export async function valideerEtappes({ basis = join(ROOT, 'public/data/alpen'), ref = null } = {}) {
  const referentie = ref || JSON.parse(await readFile(join(ROOT, 'tests/referenties/etappes.json'), 'utf8'))
  const d = await new AlpenData(async (p) => JSON.parse(await readFile(join(basis, p), 'utf8'))).start()
  const uit = []
  for (const tocht of referentie.tochten) {
    for (const et of tocht.etappes) {
      const r = { tocht: tocht.naam, van: et.van, naar: et.naar, opmerking: et.opmerking || '', bronnen: et.bronnen, informatief: !!et.informatief }
      uit.push(r)
      const zoek = (re) => d.hutten.filter((h) => h.g && new RegExp(re, 'i').test(h.naam))
      const A = zoek(et.van)
      const B = zoek(et.naar)
      let paar = null
      for (const a of A) for (const b of B) {
        if (a.id === b.id) continue
        const afst = afstand([a.lon, a.lat], [b.lon, b.lat])
        if (afst < 25000 && (!paar || afst < paar.afst)) paar = { a, b, afst }
      }
      if (!paar) { r.fout = `hut niet gevonden (${A.length} × ${B.length} kandidaten)`; continue }
      r.hutA = paar.a.naam
      r.idA = paar.a.id
      r.idB = paar.b.id
      r.hutB = paar.b.naam
      const mid = [(paar.a.lon + paar.b.lon) / 2, (paar.a.lat + paar.b.lat) / 2]
      const { g } = await d.graafVoor(bboxRond(mid[0], mid[1], paar.afst / 1000 / 2 + 12), { liften: false })
      const na = g.knoopBij(paar.a.g)
      const nb = g.knoopBij(paar.b.g)
      const basisProfiel = { ...STANDAARD_PROFIEL, ferrataVoorkeur: 1, ...tocht.profiel, ...(et.profiel || {}) }
      if (basisProfiel.modus === 'wandel') basisProfiel.maxFerrata = null
      // Kandidaten van licht naar zwaar; we nemen de lichtste zonder grote omweg (≤ 1,3 × de snelste), zoals een
      // wandelaar die zijn graad kiest. Welke nodig was staat in het rapport.
      const kand = [basisProfiel, { ...basisProfiel, maxSac: 5 }, { ...basisProfiel, maxSac: 6 }]
      if (basisProfiel.modus === 'wandel') kand.push({ ...basisProfiel, modus: 'combi', maxFerrata: 1, maxSac: Math.max(4, basisProfiel.maxSac) }, { ...basisProfiel, modus: 'combi', maxFerrata: 2, maxSac: 6 })
      // 'viaFerrata': de bron beschrijft de etappe over die ferrata; route erover dwingen (instap en uitstap als
      // via-punt, de dichtstbijzijnde eerst) zodat we de ferrata-tijd zelf toetsen en niet de wandelroute ernaast.
      let vias = []
      if (et.viaFerrata) {
        const f = d.ferratas.filter((x) => x.instap && x.uitstap && new RegExp(et.viaFerrata, 'i').test(x.naam || '')).sort((x, y) => afstand(x.instap, mid) - afstand(y.instap, mid))[0]
        if (!f) { r.fout = `ferrata ${et.viaFerrata} niet gevonden`; continue }
        vias = afstand(f.instap, [paar.a.lon, paar.a.lat]) <= afstand(f.uitstap, [paar.a.lon, paar.a.lat]) ? [f.instap, f.uitstap] : [f.uitstap, f.instap]
        vias = vias.map((q) => [q[0], q[1]])
        r.viaFerrata = f.naam
      }
      // Via-punten naar bogen zoals tochtmodel.js: dichtstbijzijnde ferrata-boog binnen 350 m
      const viaBogen = (p) => vias.map(([lon, lat]) => g.dichtstbijzijnde(lon, lat, { straalM: 350, toegestaan: (e) => g.E.f[e] > 2 && boogToegestaan(g, e, p) })).filter(Boolean).map((v) => ({ e: v.e }))
      const opl = kand.filter((p) => p === basisProfiel || p.maxSac >= basisProfiel.maxSac).map((p) => ({ p, r: routeVia(g, p, na, nb, viaBogen(p)) })).filter((x) => x.r).map((x) => ({ ...x, s: padStats(g, x.r.codes, x.p) }))
      if (!opl.length) { r.fout = 'geen route gevonden, ook niet tot T6 of ferrata B'; continue }
      // Een omweg is langer in tijd óf in afstand (een vlakke dalroute kan snel zijn maar 3× zo lang)
      const snelste = Math.min(...opl.map((x) => x.s.uren))
      const kortste = Math.min(...opl.map((x) => x.s.afstand))
      const keuze = opl.find((x) => x.s.uren <= snelste * 1.3 && x.s.afstand <= kortste * 1.5)
      const route = keuze.r
      r.profiel = keuze.p
      const s = padStats(g, route.codes, r.profiel, { extraM: (paar.a.gd || 0) + (paar.b.gd || 0) })
      r.ons = { km: s.afstand / 1000, op: s.op, af: s.af, u: s.uren, maxSac: s.maxSac, maxFerrata: s.maxFerrata, ferrata: s.ferrataLijst.map((f) => `${f.naam || 'naamloos'} ${ferrataLabel(f.rang)}`), gletsjer: s.gletsjerM, top: s.hoogste, gezekerd: Math.round(s.gezekerdM) }
      if (r.profiel !== basisProfiel) r.let = `zonder omweg pas met ${r.profiel.modus === 'combi' && basisProfiel.modus === 'wandel' ? `ferrata ${ferrataLabel(r.profiel.maxFerrata)}, ` : ''}T${r.profiel.maxSac}`
      if (r.ons?.gezekerd) r.let = [r.let, `gezekerd ${r.ons.gezekerd} m`].filter(Boolean).join(', ')
      // Namen staan soms alleen op de route-relatie: aanvullen uit de ferrata-index (zoals rekenkern.js)
      for (const f of s.ferrataLijst) if (!f.naam && f.fr >= 0) f.naam = d.ferratas[f.fr]?.naam || ''
      r.ons.ferrata = s.ferrataLijst.map((f) => `${f.naam || 'naamloos'} ${ferrataLabel(f.rang)}`)
      if (et.ferrata) r.ferrataOk = s.ferrataLijst.some((f) => new RegExp(et.ferrata, 'i').test(f.naam || ''))
      // oordelen
      r.oordeel = {}
      const maat = (k, waarden, ok) => {
        const w = waarden.filter((x) => x != null)
        if (!w.length) return
        const lo = Math.min(...w)
        const hi = Math.max(...w)
        const v = r.ons[k]
        const [mLo, mHi] = ok(lo, hi)
        r.oordeel[k] = { lo, hi, ok: v >= mLo && v <= mHi, afwijking: v < lo ? (v - lo) / lo : v > hi ? (v - hi) / hi : 0 }
      }
      maat('km', et.bronnen.map((b) => b.km), (lo, hi) => [lo * 0.8, hi * 1.2])
      maat('op', et.bronnen.filter((b) => !b.omgekeerd).map((b) => b.op), (lo, hi) => [lo - Math.max(150, lo * 0.25), hi + Math.max(150, hi * 0.25)])
      maat('af', et.bronnen.filter((b) => !b.omgekeerd).map((b) => b.af), (lo, hi) => [lo - Math.max(150, lo * 0.25), hi + Math.max(150, hi * 0.25)])
      maat('u', et.bronnen.filter((b) => !b.omgekeerd).map((b) => b.u), (lo, hi) => [lo * 0.7, hi * 1.3])
    }
  }
  return uit
}

const f1 = (v) => (v == null ? '–' : (Math.round(v * 10) / 10).toLocaleString('nl-NL'))
const cel = (r, k) => {
  const o = r.oordeel?.[k]
  if (!o) return f1(r.ons?.[k])
  const bereik = o.lo === o.hi ? f1(o.lo) : `${f1(o.lo)}–${f1(o.hi)}`
  return `${f1(r.ons[k])} (${bereik}) ${o.ok ? '✅' : '⚠️'}`
}

export function alsMarkdown(uit) {
  const regels = ['| Tocht | Etappe | km ons (bronnen) | ↑ ons (bronnen) | ↓ ons (bronnen) | tijd u ons (bronnen) | Opmerking |', '|---|---|---|---|---|---|---|']
  for (const r of uit) {
    if (r.fout) { regels.push(`| ${r.tocht} | ${r.van} → ${r.naar} | ❌ ${r.fout} | | | | |`); continue }
    const extra = [r.let, r.ferrataOk === false ? 'verwachte ferrata NIET gebruikt' : r.ferrataOk ? 'ferrata zoals bron' : '', r.ons.ferrata.length ? `ferrata: ${r.ons.ferrata.join(', ')}` : '', r.ons.gletsjer > 25 ? `gletsjer ${r.ons.gletsjer} m` : '', r.opmerking].filter(Boolean).join('; ')
    regels.push(`| ${r.tocht} | ${r.hutA} → ${r.hutB} | ${cel(r, 'km')} | ${cel(r, 'op')} | ${cel(r, 'af')} | ${cel(r, 'u')} | ${extra} |`)
  }
  const oordelen = uit.flatMap((r) => Object.values(r.oordeel || {}))
  const ok = oordelen.filter((o) => o.ok).length
  return { tabel: regels.join('\n'), samenvatting: `${uit.filter((r) => !r.fout).length}/${uit.length} etappes gerouteerd; ${ok}/${oordelen.length} maten binnen de marge.` }
}

if (process.argv[1] === import.meta.filename) {
  const uit = await valideerEtappes()
  const { tabel, samenvatting } = alsMarkdown(uit)
  console.log(tabel)
  console.log(`\n${samenvatting}`)
  if (arg('--json')) await writeFile(arg('--json'), JSON.stringify(uit, null, 1))
  if (arg('--md')) await writeFile(arg('--md'), `${tabel}\n\n${samenvatting}\n`)
}
