import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture, fixtures } from '../src/engine/apartment.js'
import { fittings } from '../src/tour/tourFittings.js'

const owner = 'house/flat/unit/chair'
function boxes(item) {
  const values = []
  fittings(item, 3.2, owner, { box: (...args) => values.push(args) }, 'high')
  return values
}

test('All catalog fixtures produce owned tour surfaces with physical extents', () => {
  for (const kind of Object.keys(fixtures)) {
    const parts = boxes(fixture(kind, 'fixture', 1, 2))
    assert(parts.length > 0, kind)
    for (const [id, role, center, size] of parts) {
      assert.equal(id, owner)
      assert(role)
      assert(center.every(Number.isFinite))
      assert(size.every((n) => n > 0 && Number.isFinite(n)))
    }
  }
})

test('Custom parts override sofa profiles and turn around the fixture center', () => {
  const item = fixture('sofa', 'seat', 4, 6, {
    z: 0.3,
    rotation: 90,
    width: 2,
    depth: 1,
    height: 1,
  })
  assert(boxes(item).some(([, , , , , radius]) => radius > 0))
  item.parts = [[0, 0.5, 0, 0.5, 0.5, 0.5, '#c8a47a']]
  const result = boxes(item)
  assert.equal(result.length, 1)
  const [id, role, center, size, angle, radius] = result[0]
  assert.equal(id, owner)
  assert.equal(role, '#c8a47a')
  assert.deepEqual(center, [3.75, 5.5, 3.75])
  assert.deepEqual(size, [1, 0.5, 0.5])
  assert.equal(angle, 90)
  assert.equal(radius, 0)
})
