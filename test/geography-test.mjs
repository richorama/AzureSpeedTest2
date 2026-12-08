import test from 'node:test'
import assert from 'node:assert/strict'
import getLocations from '../lib/locations.js'
import { regionCoordinates, nearestRegions, estimateLocation, distanceKm, wrapLongitude } from '../lib/geography.js'

test('all configured regions have valid approximate map coordinates', () => {
  for (const region of getLocations()) {
    const coordinates = regionCoordinates[region.name]
    assert.ok(coordinates, region.name)
    assert.ok(Math.abs(coordinates[0]) <= 90 && Math.abs(coordinates[1]) <= 180, region.name)
  }
})

test('nearest regions exclude failed, unmeasured and unmapped entries without mutating history', () => {
  const regions = [
    { domain: 'uk', name: 'UK South', average: 20 },
    { domain: 'fr', name: 'France Central', average: 10 },
    { domain: 'de', name: 'Germany West Central', average: 0 },
    { domain: 'ie', name: 'North Europe', average: 15 },
    { domain: 'bad', name: 'West Europe', average: NaN },
    { domain: 'pending', name: 'Spain Central' },
    { domain: 'unknown', name: 'Unknown', average: 1 },
    { domain: 'negative', name: 'Japan East', average: -1 }
  ]
  assert.deepEqual(nearestRegions(regions, [{ domain: 'fr' }]).map(region => region.domain), ['de', 'ie', 'uk'])
  assert.equal(regions[0].domain, 'uk')
  assert.equal(nearestRegions(regions, regions).length, 0)
})

test('centre requires three measurements and supports shared coordinates', () => {
  assert.equal(estimateLocation([]), null)
  const anchors = [[0, 0], [0, 0], [1, 1]].map(coordinates => ({ coordinates, average: 10 }))
  const centre = estimateLocation(anchors)
  assert.ok(centre.coordinates[0] > 0 && centre.coordinates[0] < 1)
  assert.ok(centre.coordinates[1] > 0 && centre.coordinates[1] < 1)
})

test('nearby European regions with significant RTT overhead stay nearby', () => {
  const anchors = [[51.51, -0.13], [48.86, 2.35], [52.37, 4.9]]
    .map((coordinates, index) => ({ coordinates, average: [35, 38, 40][index] }))
  const centre = estimateLocation(anchors)
  assert.ok(anchors.every(anchor => distanceKm(centre.coordinates, anchor.coordinates) < 500), JSON.stringify(centre))
})

test('centre is pulled towards the fastest region and tolerates zero RTT', () => {
  const coordinates = [[0, 0], [0, 10], [0, 20]]
  const equal = estimateLocation(coordinates.map(point => ({ coordinates: point, average: 10 })))
  const faster = estimateLocation(coordinates.map((point, index) => ({ coordinates: point, average: index === 0 ? 0 : 10 })))
  assert.ok(Math.abs(equal.coordinates[1] - 10) < 0.001)
  assert.ok(faster.coordinates[1] > 0 && faster.coordinates[1] < equal.coordinates[1])
})

test('centre handles the date line rather than averaging through Greenwich', () => {
  const anchors = [[10, 179], [10, -179], [12, 180]].map(coordinates => ({ coordinates, average: 20 }))
  const centre = estimateLocation(anchors)
  assert.ok(Math.abs(centre.coordinates[1]) > 179)
  assert.ok(centre.coordinates[0] > 10 && centre.coordinates[0] < 12)
  assert.equal(wrapLongitude(181), -179)
})

test('an undefined spherical centre is not displayed', () => {
  const anchors = [[0, 0], [0, 120], [0, -120]].map(coordinates => ({ coordinates, average: 10 }))
  assert.equal(estimateLocation(anchors), null)
})
