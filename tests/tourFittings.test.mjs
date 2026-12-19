import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture, fixtures } from '../src/engine/apartment.js'
import { cross, dot, sub } from '../src/tour/tourCamera.js'
import { roundedBox } from '../src/tour/profiles.js'
import { fittings } from '../src/tour/tourFittings.js'

const owner = 'house/flat/unit/chair'
function boxes(item, detail = 'high', address = owner) {
  const values = []
  fittings(
    item,
    3.2,
    address,
    {
      box: (id, role, center, size, angle, radius = 0) =>
        values.push([
          id,
          role,
          center,
          roundedBox(size, radius, detail === 'high' ? 3 : 1),
          angle,
          radius,
        ]),
      shape: (id, role, mesh, center, angle) => values.push([id, role, center, mesh, angle]),
    },
    detail,
  )
  return values
}

test('All catalog fixtures produce owned tour surfaces with physical extents', () => {
  for (const kind of Object.keys(fixtures)) {
    const parts = boxes(fixture(kind, 'fixture', 1, 2))
    assert(parts.length > 0, kind)
    for (const [id, role, center, mesh] of parts) {
      assert.equal(id, owner)
      assert(role)
      assert(center.every(Number.isFinite))
      assert(mesh.positions.every(Number.isFinite))
      assert.equal(mesh.positions.length, mesh.normals.length)
      assert(
        mesh.indices.every((n) => n >= 0 && n < mesh.positions.length / 3 && Number.isInteger(n)),
      )
      for (let j = 0; j < mesh.normals.length; j += 3)
        assert(Math.abs(Math.hypot(...mesh.normals.slice(j, j + 3)) - 1) < 1e-8, kind)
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
  const [id, role, center, mesh, angle, radius] = result[0]
  assert.equal(id, owner)
  assert.equal(role, '#c8a47a')
  assert.deepEqual(center, [3.75, 5.5, 3.75])
  assert.deepEqual(mesh, roundedBox([1, 0.5, 0.5], 0))
  assert.equal(angle, 90)
  assert.equal(radius, 0)
})

test('Print composition is stable across detail levels and varies by owner', () => {
  const print = fixture('picture', 'art', 0, 0)
  const composition = (address, detail) =>
    boxes(print, detail, address).map(([, role, center]) => [role, center])
  const first = composition('room/galleryA', 'high')
  assert.deepEqual(composition('room/galleryA', 'low'), first)
  assert.notDeepEqual(composition('room/galleryB', 'high'), first)
})

test('Shaped furniture stays inside the same physical envelope at both detail levels', () => {
  for (const kind of Object.keys(fixtures)) {
    const item = fixture(kind, 'i', 0, 0)
    const extent = [item.width / 2, item.depth / 2, item.height]
    for (const detail of ['high', 'low']) {
      const meshes = boxes(item, detail)
      let floor = Infinity
      let triangles = 0
      for (const [, , center, { positions, indices, normals }] of meshes) {
        const triple = (values, k) => values.slice(3 * k, 3 * k + 3)
        for (let i = 0; i < indices.length; i += 3) {
          const face = indices.slice(i, i + 3)
          const [a, b, c] = face.map((k) => triple(positions, k))
          const normal = cross(sub(b, a), sub(c, a))
          const agreement = face.reduce((sum, k) => sum + dot(normal, triple(normals, k)), 0)
          assert(agreement > 1e-14, kind + ' winding')
        }
        triangles += indices.length / 3
        for (let i = 0; i < positions.length; i++) {
          const axis = i % 3
          const p = center[axis] + positions[i] - (axis === 2 ? 3.2 : 0)
          if (axis === 2) floor = Math.min(floor, p)
          assert(Math.abs(p) <= extent[axis] + 1e-8, kind + ' axis ' + axis + ' at ' + p)
        }
      }
      assert(Math.abs(floor) < 1e-8, kind + ' contact')
      assert(triangles <= (detail === 'high' ? 12000 : 3000), kind + ' budget')
    }
  }
})
