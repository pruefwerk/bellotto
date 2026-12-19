import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apartment, fixture, createScene, createSpatialIndex } from '../src/index.js'
import { roomContains } from '../src/engine/regions.js'
import { rect2, dist } from '../src/engine/polygon.js'
import { roomStops, visitor, blockers, touchesBarrier } from '../src/tour/tourStops.js'
import { residence } from '../examples/spatial.mjs'

const local = (p) => p
function stops(rooms, options = {}, height = 2.8) {
  return roomStops({ spaces: rooms, openings: [], z: 0, height }, '', local, options)
}
function checkValid(room, stop, level) {
  const b = visitor()
  assert(stop.available, room.id + ' ' + stop.reason)
  for (const pose of [stop, ...stop.alternatives]) {
    assert(roomContains(room, pose.eye, false))
    assert.equal(pose.eye[2], level.z + b.eyeHeight)
    assert(dist(pose.eye, pose.target) > 0.01)
    for (const obstacle of blockers(room, b))
      assert(!obstacle.sides.some(([a, c]) => touchesBarrier(pose.eye, pose.eye, a, c, b.radius)))
  }
}
test('Tour views frame the sofa from the front and preserve stable selection after reordering', () => {
  const models = [
    ...Object.values(residence().interiors),
    apartment('studio', { width: 9, depth: 12 }),
    apartment('maisonette'),
    apartment('openPlan', { depth: 11 }),
  ]
  for (const doc of models)
    for (const level of doc.levels) {
      const original = roomStops(level, '', local)
      for (const room of level.spaces) {
        const stop = original.find((s) => s.id === room.id)
        checkValid(room, stop, level)
        if (room.kind === 'living') {
          const sofa = room.items.find((i) => i.kind === 'sofa')
          assert(stop.eye[1] > sofa.y)
          assert.deepEqual(stop.target.slice(0, 2), [sofa.x, sofa.y])
        }
        room.items.reverse()
      }
      level.spaces.reverse()
      level.openings.reverse()
      assert.deepEqual(roomStops(level, '', local), original)
    }
})
test('Tour rooms retain elevation under a rotated apartment and translated building', () => {
  const doc = residence(),
    id = Object.keys(doc.interiors)[1]
  doc.buildings[0].rotation = 23
  doc.buildings[0].x += 10000
  doc.placements[id] = { x: 14.1, y: 11.96, rotation: 180 }
  const index = createSpatialIndex(doc)
  const l = createScene(doc).openApartment(id).document().levels[0]
  const toWorld = (p) => index.unitToWorld(id, p),
    toLocal = (p) => index.worldToUnit(id, p)
  const stops = roomStops(l, id + '/unit/', toWorld)
  const stop = stops.find((s) => s.id.endsWith('/l0-s0'))
  assert(Math.abs(stop.eye[2] - 4.6) < 1e-8)
  for (const s of stops) assert(index.locate(s.eye).some((e) => e.id === s.id))
  const pose = stop.alternatives[0]
  const changed = roomStops(l, id + '/unit/', toWorld, { overrides: { [stop.id]: pose }, toLocal })
  assert.deepEqual(changed.find((s) => s.id === stop.id).eye, pose.eye)
})
test('Tour stops reject invalid overrides and explain unavailable positions', () => {
  const room = {
    id: 'A',
    kind: 'living',
    polygon: rect2(0, 0, 6, 6),
    holes: [rect2(2, 2, 2, 2)],
    items: [fixture('armchair', 'arm', 1, 1, { rotation: 45 })],
  }
  const concave = {
    id: 'B',
    kind: 'hall',
    polygon: [
      [6, 0],
      [12, 0],
      [12, 1],
      [7, 1],
      [7, 5],
      [6, 5],
    ],
  }
  const both = stops([room, concave])
  for (const [j, r] of [room, concave].entries()) checkValid(r, both[j], { z: 0 })
  const target = [5, 4, 0.9]
  const override = (eye, t = target, fov = 60) =>
    stops([room], { overrides: { A: { eye, target: t, fov } } })
  for (const eye of [
    [1, 1, 1.5],
    [1.55, 1, 1.5],
    [3, 3, 1.5],
    [3, 4.1, 1.5],
    [5, 4, 0],
    [1, 1, 3],
    [NaN, 2, 1.5],
  ])
    assert.throws(() => override(eye), /override/)
  assert.throws(() => override([5, 5, 1.5], target, NaN), /override/)
  assert.throws(() => override([5, 5, 1.5], [5, 5, 0.9]), /override/)
  assert.deepEqual(override([5, 5, 1.5])[0].eye, [5, 5, 1.5])
  for (const val of [-1, 0, Infinity, NaN])
    assert.throws(() => stops([room], { bodyRadius: val }), /clearance/)
  const narrow = { ...room, polygon: rect2(0, 0, 0.5, 2), items: [], holes: [] }
  const full = { ...narrow, polygon: rect2(0, 0, 2, 2), items: [fixture('bed', 'bed', 1, 1)] }
  const blocked = [stops([room], {}, 1.7), stops([narrow]), stops([full])]
  assert.deepEqual(
    blocked.map(([s]) => s.reason),
    ['Insufficient headroom', 'Room too narrow', 'No clear eye position'],
  )
  assert(blocked.every(([s]) => !s.available && s.focus.every(Number.isFinite)))
  assert(stops([narrow], { bodyRadius: 0.14 })[0].available)
})
