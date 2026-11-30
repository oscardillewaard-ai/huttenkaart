// Pure functies zonder data: hutindeling en clubs, namen koppelen, seizoen, sneeuw, boeking, kosten, terugweg.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { soortVan, eigenaarKlasse, naamGelijk, gegenrecht } from '../tools/alpen/indeling.mjs'
import { openInPeriode, seizoenBereiken, sneeuwgrens, sneeuwRisico } from '../public/js/seizoen.js'
import { boekingInfo, tijdlijn } from '../public/js/boeking.js'
import { kostenRaming } from '../public/js/kosten.js'
import { plandatum, taxiIndicatie, ovReis } from '../public/js/terugweg.js'
import { knoopSleutel, tegelsIn, voegTegelsSamen } from '../public/js/tegels.js'
import { tileId } from '../tools/alpen/pmtiles.mjs'

const hut = (naam, tags = {}) => ({ soort: 'hut', tags: { tourism: 'alpine_hut', name: naam, ...tags } })

test('Almhütten zonder bedden of club zijn eetplekken, echte hutten blijven hutten', () => {
  assert.equal(soortVan(hut('Brunnalm'), 1500).soort, 'eten')
  assert.equal(soortVan(hut('Malga Fosse'), 2000).soort, 'eten')
  assert.equal(soortVan(hut('Gjaidalm', { capacity: '40' }), 1700).soort, 'hut')
  assert.equal(soortVan(hut('Wiesalm', { operator: 'ÖAV Sektion Linz' }), 1700).soort, 'hut')
  assert.equal(soortVan(hut('Rifugio Alpe Pozza'), 1900).soort, 'hut')
  assert.equal(soortVan(hut('Simonyhütte'), 2200).soort, 'hut')
  assert.equal(soortVan({ soort: 'hut', tags: { tourism: 'wilderness_hut', name: 'Bivacco Fiamme Gialle' } }, 3000).bemand, false)
  assert.equal(soortVan({ soort: 'logies', tags: { tourism: 'guest_house', name: 'Gasthof Post' } }, 800), null)
  assert.equal(soortVan({ soort: 'logies', tags: { tourism: 'guest_house', name: 'Berghaus Hütte' } }, 1900).soort, 'hut')
})

test('clubherkenning: volgorde, umlauten, Duitse secties met hutten in Oostenrijk', () => {
  assert.equal(eigenaarKlasse('Sektion Austria des ÖAV'), 'ÖAV')
  assert.equal(eigenaarKlasse('OeAV Sektion Austria'), 'ÖAV')
  assert.equal(eigenaarKlasse('DAV Sektion München'), 'DAV')
  assert.equal(eigenaarKlasse('Sektion Bayreuth', 'AT'), 'DAV')
  assert.equal(eigenaarKlasse('Sektion Edelweiss', 'AT'), 'ÖAV')
  assert.equal(eigenaarKlasse('Alpenverein Südtirol'), 'AVS')
  assert.equal(eigenaarKlasse('Società degli Alpinisti Tridentini'), 'CAI')
  assert.equal(eigenaarKlasse('C.A.I. sezione di Milano'), 'CAI')
  assert.equal(eigenaarKlasse('SAC Sektion Bern'), 'SAC')
  assert.equal(eigenaarKlasse('Club Alpin Svizzer - Secziun Engiadina Bassa'), 'SAC')
  assert.equal(eigenaarKlasse('Naturfreunde Lenzing'), 'NF')
  assert.equal(eigenaarKlasse('Familie Wieser'), 'prive')
  assert.equal(eigenaarKlasse(''), null)
  assert.equal(gegenrecht('DAV').waarde, 'ja')
  assert.equal(gegenrecht(null).waarde, 'onbekend')
})

test('namen koppelen: stopwoorden en samenstellingen tellen niet', () => {
  assert.ok(naamGelijk('Rifugio Vajolet', 'Vajolethütte') >= 0.85)
  assert.ok(naamGelijk('Simonyhütte', 'Simony-Hütte') >= 0.85)
  assert.ok(naamGelijk('Simonyhütte', 'Adamekhütte') < 0.85)
})

test('seizoen uit opening_hours: maanden, dagen, winter over de jaarwisseling, onbekend blijft onbekend', () => {
  assert.equal(openInPeriode('Jun-Sep', '2027-09-02'), true)
  assert.equal(openInPeriode('Jun 20-Sep 15', '2027-09-20'), false)
  assert.equal(openInPeriode('Jun 20-Sep 15 07:00-22:00', '2027-09-10', '2027-09-14'), true)
  assert.equal(openInPeriode('Jun 20-Sep 15', '2027-09-10', '2027-09-20'), false)
  assert.equal(openInPeriode('Dec 26-Apr 15; Jun-Sep', '2027-01-05'), true)
  assert.equal(openInPeriode('Mo-Su 08:00-18:00', '2027-09-02'), null)
  assert.equal(openInPeriode(null, '2027-09-02'), null)
  assert.equal(openInPeriode('24/7', '2027-09-02'), true)
  assert.deepEqual(seizoenBereiken('Jun'), { open: [[152, 181]], dicht: [] })
})

test('sneeuw: grens per halve maand en noordhellingen tellen zwaarder (schatting)', () => {
  assert.equal(sneeuwgrens('2027-09-03'), 3000)
  assert.ok(sneeuwgrens('2027-06-02') < sneeuwgrens('2027-08-10'))
  // klim naar het zuiden (noordhelling) tot 2900 m begin juli
  const profiel = Array.from({ length: 50 }, (_, i) => ({ d: i * 50, h: 2300 + i * 14, lon: 11, lat: 46.5 - i * 0.0004 }))
  const r = sneeuwRisico(profiel, '2027-07-01')
  assert.ok(r.mNoord > 0 && r.niveau !== 'laag')
  assert.equal(sneeuwRisico(profiel.map((p) => ({ ...p, h: p.h - 1000 })), '2027-08-15').niveau, 'laag')
})

test('boeking: eigen lijst gaat voor, hut-reservation-deeplink alleen met ingevuld id, anders eerlijk "onbekend"', () => {
  const lijst = { systemen: { 'hut-reservation': { naam: 'hut-reservation.org', url: 'https://www.hut-reservation.org', deeplink: 'https://www.hut-reservation.org/reservation/book-hut/{hrId}' } }, hutten: { n1: { systeem: 'hut-reservation', hrId: '123', boekingVanaf: '2027-01-15', laatstGecheckt: '2026-11-30' } } }
  const a = boekingInfo({ id: 'n1', naam: 'A', club: 'DAV', contact: {} }, lijst, '2026-11-30')
  assert.equal(a.links[0].url, 'https://www.hut-reservation.org/reservation/book-hut/123')
  assert.equal(a.bron.soort, 'eigen lijst')
  const b = boekingInfo({ id: 'n2', naam: 'B', club: 'DAV', contact: { web: 'www.b.at' }, avId: { dav: '42' } }, lijst, '2026-11-30')
  assert.ok(!b.links.some((l) => /hut-reservation/.test(l.url)), 'geen deeplink zonder id')
  assert.ok(b.links.some((l) => l.url === 'https://www.b.at'))
  assert.ok(b.links.some((l) => /alpenvereinaktiv/.test(l.url)))
  assert.equal(b.boekingVanaf, null)
  const t = tijdlijn([{ id: 'n1', naam: 'A', contact: {} }, { id: 'n2', naam: 'B', contact: {} }], lijst, '2027-09-02', '2026-11-30', '2026-11-30')
  assert.equal(t[1].nacht, '2027-09-03')
  assert.equal(t[0].adviesSoort, 'ervaringsregel')
})

test('kosten: lid goedkoper, eigen prijs gaat voor, alles anders als schatting gemarkeerd', () => {
  const h = [{ naam: 'X', bemand: true, club: 'DAV', gegenrecht: { waarde: 'ja' } }, { naam: 'Y', bemand: true, club: 'prive' }]
  const lid = kostenRaming({ hutten: h, start: { lon: 11.6, lat: 46.4, land: 'IT' }, dagen: 3 }, { lid: true })
  const geen = kostenRaming({ hutten: h, start: { lon: 11.6, lat: 46.4, land: 'IT' }, dagen: 3 }, { lid: false })
  assert.ok(lid.totaal < geen.totaal)
  assert.ok(lid.regels.every((r) => r.schatting))
  const eigen = kostenRaming({ hutten: h, boeking: [{ prijsHP: 70, prijsHPLid: 55, valuta: 'EUR' }], dagen: 3 }, { lid: true })
  assert.equal(eigen.regels[0].bedrag, 55)
  assert.equal(eigen.regels[0].schatting, false)
})

test('terugweg: plandatum binnen de ov-horizon, taxi-indicatie, Transitous-antwoord omgezet', async () => {
  const nu = new Date('2026-11-30T12:00:00Z')
  assert.deepEqual(plandatum('2026-12-04', nu), { datum: '2026-12-04', vervangend: false })
  const v = plandatum('2027-09-05', nu) // zondag
  assert.equal(v.vervangend, true)
  assert.equal(new Date(`${v.datum}T12:00:00Z`).getUTCDay(), 0)
  assert.ok((new Date(`${v.datum}T12:00:00Z`) - nu) / 864e5 <= 9)
  const t = taxiIndicatie([11.5, 46.5], [11.6, 46.45])
  assert.ok(t.km > 5 && t.bedrag > 10 && t.schatting)
  const nep = async (url) => { assert.match(url, /api\.transitous\.org\/api\/v5\/plan\?fromPlace=46\.5/); return { ok: true, json: async () => ({ itineraries: [{ startTime: 'a', endTime: 'b', duration: 3600, transfers: 1, legs: [{ mode: 'WALK', duration: 60 }, { mode: 'BUS', routeShortName: '180', from: { name: 'X' }, to: { name: 'Y' }, duration: 3000 }] }] }) } }
  const r = await ovReis([11.5, 46.5], [11.6, 46.45], '2026-12-04', { doeFetch: nep })
  assert.equal(r[0].minuten, 60)
  assert.equal(r[0].stappen[1].lijn, '180')
})

test('tegels: namen in een bbox en exacte knoopsleutels; samenvoegen deelt knopen op dezelfde coördinaat', () => {
  assert.deepEqual(tegelsIn([11.6, 46.4, 11.7, 46.45]), ['x26y11'])
  assert.notEqual(knoopSleutel(115000001, 464000000), knoopSleutel(115000000, 464000001))
  const t = (x0, tegel) => ({ tegel, nodes: { dx: [x0, 1000], dy: [464000000, 0], e: [2000, 2010] }, edges: { a: [0], b: [1], l: [10], op: [10], af: [0], k: [0], s: [2], f: [0], n: [0], gs: [0, 0], gx: [], gy: [], ge: [] }, namen: [''] })
  const s = voegTegelsSamen([t(115000000, 'a'), t(115001000, 'b')])
  assert.equal(s.nx.length, 3, 'de gedeelde knoop telt één keer')
  assert.equal(s.E.a.length, 2)
})

test('PMTiles-tegelnummers volgen de Hilbert-curve uit de v3-specificatie', () => {
  assert.equal(tileId(0, 0, 0), 0)
  assert.deepEqual([[0, 0], [0, 1], [1, 1], [1, 0]].map(([x, y]) => tileId(1, x, y)), [1, 2, 3, 4])
  assert.equal(tileId(2, 0, 0), 5)
})
