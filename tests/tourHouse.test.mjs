import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createScene, createSpatialIndex } from '../src/index.js'
import { tourHouse } from '../examples/tourHouse.mjs'
import { compileTour } from '../src/tour/tourPlan.js'

test('Juniper House is a validated site with connected rooms, isolated markers and no furniture overlaps', () => {
  const model = tourHouse()
  const address = Object.keys(model.interiors)[0]
  const site = createScene(model),
    unit = site.openApartment(address)
  assert.deepEqual(unit.summary().warnings, [])
  const [level] = unit.document().levels
  assert.equal(level.height, 3.1)
  assert.equal(unit.summary().area, 140)
  assert.equal(model.features.filter((f) => f.kind === 'tree' && f.width > 1).length, 12)
  assert(model.features.some((f) => f.kind === 'water'))
  const index = createSpatialIndex(model)
  const plan = compileTour(model)
  assert.deepEqual(plan.diagnostics, [])
  const rooms = plan.stops.filter((s) => s.kind === 'room')
  assert.equal(rooms.length, level.spaces.length)
  for (const room of level.spaces) {
    const stop = rooms.find((s) => s.element === address + '/unit/' + room.id)
    assert(stop.available, room.name)
    assert(index.locate(stop.eye).some((e) => e.id === stop.element))
    assert(unit.route(level.spaces[0].id, room.id))
  }
  for (const ref of model.attachments) {
    const local = unit.document().attachments.find((a) => a.id === ref.id)
    const pos = unit.resolve(local.anchor).position
    assert.deepEqual(index.unitToWorld(address, pos), site.resolve(ref.anchor).position)
  }
})

import { makeBatch, stride } from '../src/tour/tourBatch.js'
import { readFileSync } from 'node:fs'
test('Showcase tiers preserve owners and use less geometry at distance', () => {
  const p = compileTour(tourHouse(), { presentation: true })
  for (const scope of p.scopes) {
    const low = makeBatch(p, scope, 'low'),
      high = makeBatch(p, scope, 'high')
    const owners = (b) => new Set(b.ranges.map((r) => r.owner))
    assert.deepEqual(owners(high), owners(low))
    assert(high.indices.length > low.indices.length)
    for (const b of [high, low]) {
      assert(b.vertices.every(Number.isFinite))
      assert(b.indices.every((i) => i < b.vertices.length / stride))
      assert(b.glass.length > 0 && b.glass.every((r) => r.start >= b.opaque))
      if (!scope.exterior) assert(b.ranges.some((r) => r.group === 'cap'))
    }
  }
})
test('Solar Court and linked maisonette retain equipment, elevations and placement diagnostics', () => {
  const read = (name) =>
    compileTour(JSON.parse(readFileSync(new URL('../examples/' + name + '.json', import.meta.url))))
  const p = read('solar-court'),
    site = makeBatch(p, p.scopes[0])
  assert.equal(
    new Set(site.ranges.filter((r) => r.owner.includes('/mount/')).map((r) => r.owner)).size,
    7,
  )
  const linked = read('linked')
  assert.equal(linked.scopes.length, 3)
  assert(makeBatch(linked, linked.scopes[0], 'low').diagnostics.some((d) => d.includes('inset')))
  assert.deepEqual(
    linked.scopes.slice(1).map((s) => s.bounds[2]),
    [0, 2.8],
  )
})
