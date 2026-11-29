import { test } from 'node:test'
import assert from 'node:assert/strict'
import { uren, tijdTekst, ferrataSnelheid, kmTekst } from '../public/js/tijd.js'

test('DAV/DIN 33466: 12 km vlak = 3 u; 900 m omhoog = 3 u; samen 4,5 u', () => {
  assert.equal(uren(12000, 0, 0), 3)
  assert.equal(uren(0, 900, 0), 3)
  assert.equal(uren(12000, 900, 0), 4.5) // max + ½ min
})

test('afdaling gaat sneller dan klimmen', () => {
  assert.ok(uren(0, 0, 900) < uren(0, 900, 0))
  assert.equal(uren(0, 0, 1000), 2)
})

test('tempo schaalt de tijd', () => {
  assert.equal(uren(12000, 0, 0, { tempo: 1.5 }), 2)
})

test('ferrata: hoe zwaarder, hoe langzamer omhoog', () => {
  const t = (r) => uren(0, 300, 0, { snelheid: ferrataSnelheid(r) })
  assert.ok(t(1) < t(3) && t(3) < t(5))
  assert.equal(ferrataSnelheid(null).op, ferrataSnelheid(3).op) // onbekend: neem C aan
})

test('tijdtekst en afstandstekst', () => {
  assert.equal(tijdTekst(0.5), '30 min')
  assert.equal(tijdTekst(3.75), '3 u 45 min')
  assert.equal(tijdTekst(2), '2 u')
  assert.equal(kmTekst(1234), '1,2 km')
})
