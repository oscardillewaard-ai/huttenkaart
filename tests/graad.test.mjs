import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ferrataRang, ferrataLabel, ferrataLabelLang, sacCode, codeFerrata, rangVanCode, F_ONBEKEND, rangVanLetter } from '../public/js/graad.js'

test('via_ferrata_scale 0–6 wordt A–F (Schall/Hüsler)', () => {
  assert.equal(ferrataLabel(ferrataRang('0')), '0') // gezekerd pad
  assert.equal(ferrataLabel(ferrataRang('0+')), '0+')
  assert.equal(ferrataLabel(1.5), 'A/B')
  for (const [osm, letter] of [['1', 'A'], ['2', 'B'], ['3', 'C'], ['4', 'D'], ['5', 'E'], ['6', 'F']]) assert.equal(ferrataLabel(ferrataRang(osm)), letter, osm)
})

test('letters, K-schaal, plus/min en bereiken die in OSM voorkomen', () => {
  assert.equal(ferrataRang('C'), 3)
  assert.equal(ferrataRang('K3'), 3)
  assert.equal(ferrataRang('2+'), 2.5)
  assert.equal(ferrataRang('3-'), 2.5)
  assert.equal(ferrataRang('B/C'), 3)
  assert.equal(ferrataRang('3;4'), 4)
  assert.equal(ferrataLabel(2.5), 'B/C')
  assert.equal(ferrataLabelLang(3), 'C (K3)')
})

test('onbekend blijft onbekend, nooit stilletjes 0', () => {
  for (const v of [undefined, null, '', 'moeilijk', '7', 'x']) assert.equal(ferrataRang(v), null, String(v))
  assert.equal(ferrataLabel(null), 'onbekend')
  assert.equal(codeFerrata(null), F_ONBEKEND)
  assert.equal(rangVanCode(F_ONBEKEND), null)
})

test('code in de graaf is omkeerbaar', () => {
  for (const r of [0, 0.5, 1, 2.5, 3, 6]) assert.equal(rangVanCode(codeFerrata(r)), r)
  assert.equal(rangVanLetter('C'), 3)
  assert.equal(rangVanLetter('A−'), 0)
})

test('sac_scale → T1–T6', () => {
  const rij = ['hiking', 'mountain_hiking', 'demanding_mountain_hiking', 'alpine_hiking', 'demanding_alpine_hiking', 'difficult_alpine_hiking']
  rij.forEach((v, i) => assert.equal(sacCode(v), i + 1))
  assert.equal(sacCode('T4'), 4)
  assert.equal(sacCode(undefined), 0)
  assert.equal(sacCode('onzin'), 0)
})
