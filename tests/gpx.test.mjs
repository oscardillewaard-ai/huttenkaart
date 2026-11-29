import { test } from 'node:test'
import assert from 'node:assert/strict'
import { maakGpx, gpxBestandsnaam } from '../public/js/gpx.js'

const tocht = {
  naam: 'Mijn <tocht> & "meer"',
  dagen: [
    { naam: 'Dag 1: A → B', lijn: [[11.1, 46.1, 1500], [11.2, 46.2, 1600]], waypoints: [{ naam: 'Hut A', lon: 11.1, lat: 46.1, hoogte: 1500, omschrijving: '1500 m', sym: 'Lodge' }, { naam: 'Instap Steig', lon: 11.15, lat: 46.15, hoogte: 1550, sym: 'Danger Area' }] },
    { naam: 'Dag 2: B → C', lijn: [[11.2, 46.2, 1600], [11.3, 46.3, 2000]], waypoints: [{ naam: 'Hut A', lon: 11.1, lat: 46.1, hoogte: 1500 }, { naam: 'Hut C', lon: 11.3, lat: 46.3, hoogte: 2000 }] },
  ],
}

test('hele tocht: één trk met een trkseg per dag; hutten staan één keer als waypoint', () => {
  const x = maakGpx(tocht)
  assert.equal((x.match(/<trk>/g) || []).length, 1)
  assert.equal((x.match(/<trkseg>/g) || []).length, 2)
  assert.equal((x.match(/<name>Hut A<\/name>/g) || []).length, 1)
  assert.match(x, /<name>Instap Steig<\/name>/)
  assert.match(x, /<ele>1500<\/ele>/)
})

test('één dag: alleen die lijn en zijn waypoints', () => {
  const x = maakGpx(tocht, 1)
  assert.equal((x.match(/<trkpt /g) || []).length, 2)
  assert.doesNotMatch(x, /Instap Steig/)
})

test('XML-tekens in namen worden ontsnapt', () => {
  const x = maakGpx(tocht)
  assert.match(x, /Mijn &lt;tocht&gt; &amp; &quot;meer&quot;/)
  assert.doesNotMatch(x, /<tocht>/)
})

test('bestandsnamen zijn veilig', () => {
  assert.equal(gpxBestandsnaam('Rosengarten: 5 dagen!', null), 'rosengarten-5-dagen.gpx')
  assert.equal(gpxBestandsnaam('Tocht', 2), 'tocht-dag-3.gpx')
  assert.equal(gpxBestandsnaam('???', null), 'tocht.gpx')
})
