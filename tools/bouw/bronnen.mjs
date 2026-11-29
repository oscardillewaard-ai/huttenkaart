// Ophalen van brondata voor het bouwen van een gebiedspakket. Alles wordt in
// tmp/bron/ gecachet, zodat opnieuw bouwen geen netwerk kost en de publieke
// diensten niet onnodig belast worden. Gebruikersregels die we volgen:
//  - een eerlijke User-Agent, hooguit één Overpass-verzoek tegelijk en een pauze ertussen;
//  - bij 429/504 wachten en opnieuw proberen (nooit bonken);
//  - het Overpass-adres staat in OVERPASS_URL (standaard een publieke instantie).
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export const BRON_DIR = join(import.meta.dirname, '../../tmp/bron')
export const UA = 'huttenkaart/0.1 (persoonlijk hobbyproject; bouwscript, gecachet)'
const OVERPASS = process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter'
const slaap = (ms) => new Promise((r) => setTimeout(r, ms))

async function leesCache(pad) {
  try {
    return await readFile(pad)
  } catch {
    return null
  }
}

async function bewaar(pad, data) {
  await mkdir(dirname(pad), { recursive: true })
  await writeFile(pad, data)
}

/** Overpass-vraag met cache op naam. Geeft het JSON-object terug. */
export async function overpass(naam, vraag, { opnieuw = false } = {}) {
  const pad = join(BRON_DIR, `${naam}.json`)
  if (!opnieuw) {
    const c = await leesCache(pad)
    if (c) return JSON.parse(c)
  }
  for (let poging = 1; poging <= 6; poging++) {
    try {
      const res = await fetch(OVERPASS, {
        method: 'POST',
        headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(vraag),
        signal: AbortSignal.timeout(300_000),
      })
      if (res.ok) {
        const tekst = await res.text()
        JSON.parse(tekst) // controleren
        await bewaar(pad, tekst)
        await slaap(8000) // beleefd: pauze voor de volgende vraag
        return JSON.parse(tekst)
      }
      console.warn(`  Overpass ${naam}: HTTP ${res.status}, poging ${poging}`)
    } catch (e) {
      console.warn(`  Overpass ${naam}: ${e.message}, poging ${poging}`)
    }
    await slaap(15_000 * poging)
  }
  throw new Error(`Overpass gaf geen antwoord voor ${naam}`)
}

/** Gewone JSON-GET met cache. */
export async function haalJson(naam, url, opties = {}) {
  const pad = join(BRON_DIR, `${naam}.json`)
  const c = await leesCache(pad)
  if (c) return JSON.parse(c)
  for (let poging = 1; poging <= 4; poging++) {
    const res = await fetch(url, { ...opties, headers: { 'User-Agent': UA, Accept: 'application/json', ...(opties.headers || {}) }, signal: AbortSignal.timeout(120_000) })
    if (res.ok) {
      const tekst = await res.text()
      await bewaar(pad, tekst)
      return JSON.parse(tekst)
    }
    console.warn(`  ${naam}: HTTP ${res.status}, poging ${poging}`)
    await slaap(5000 * poging)
  }
  throw new Error(`Geen antwoord voor ${naam}`)
}

/** Binair bestand met cache (hoogtetegels). */
export async function haalBytes(naam, url) {
  const pad = join(BRON_DIR, naam)
  const c = await leesCache(pad)
  if (c) return c
  for (let poging = 1; poging <= 4; poging++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60_000) })
    if (res.ok) {
      const b = Buffer.from(await res.arrayBuffer())
      await bewaar(pad, b)
      return b
    }
    await slaap(2000 * poging)
  }
  throw new Error(`Geen antwoord voor ${url}`)
}

// ---- De vragen ----

const wegen =
  'primary|secondary|tertiary|unclassified|residential|track|path|footway|steps|via_ferrata|bridleway|cycleway|pedestrian|living_street|service'

export const vraagWegen = (b) =>
  `[out:json][timeout:280];way["highway"~"^(${wegen})$"]["area"!="yes"]["access"!~"^(private|no)$"]["service"!~"^(driveway|parking_aisle|drive-through|emergency_access)$"]["footway"!~"^(sidewalk|crossing)$"](${b[1]},${b[0]},${b[3]},${b[2]});out body geom qt;`

export const vraagHutten = (b) =>
  `[out:json][timeout:120];(nwr["tourism"~"^(alpine_hut|wilderness_hut)$"](${b[1]},${b[0]},${b[3]},${b[2]});` +
  `nwr["amenity"="shelter"]["shelter_type"="basic_hut"](${b[1]},${b[0]},${b[3]},${b[2]});` +
  `nwr["tourism"~"^(guest_house|hotel|hostel)$"]["name"~"[Hh][üu]tte|[Rr]ifugio|[Bb]ivacco|[Bb]iwak|[Hh]aus|[Hh]eim|[Hh]ut"]["ele"](${b[1]},${b[0]},${b[3]},${b[2]}););out center meta tags;`

const bb = (b) => `(${b[1]},${b[0]},${b[3]},${b[2]})`
// In drie kleine vragen, want één grote krijgt van publieke servers een 504.
export const vragenPoi = (b) => ({
  natuur: `[out:json][timeout:120];(node["natural"="peak"]["name"]${bb(b)};node["natural"="saddle"]["name"]${bb(b)};node["mountain_pass"="yes"]["name"]${bb(b)};);out tags;`,
  lift: `[out:json][timeout:120];(node["aerialway"="station"]${bb(b)};way["aerialway"~"^(cable_car|gondola|chair_lift|mixed_lift|funicular)$"]${bb(b)};);out center tags geom;`,
  dal: `[out:json][timeout:120];(node["highway"="bus_stop"]["name"]${bb(b)};node["railway"~"^(station|halt)$"]["name"]${bb(b)};nwr["amenity"="parking"]["name"]["access"!~"^(private|no|customers)$"]["parking"!~"^(underground|multi-storey|rooftop|street_side|lane)$"]${bb(b)};node["place"~"^(town|village|hamlet)$"]["name"]${bb(b)};);out center tags;`,
})
