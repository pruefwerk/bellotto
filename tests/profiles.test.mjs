import test from 'node:test'
import assert from 'node:assert/strict'
import { roundedBox } from '../src/tour/profiles.js'

function checkBox(size, radius, segments) {
  const { positions, normals, indices } = roundedBox(size, radius, segments)
  assert.equal(positions.length, normals.length)
  assert(positions.every(Number.isFinite))
  for (let i = 0; i < 3; i++) {
    const values = positions.filter((_, k) => k % 3 === i)
    assert(Math.abs(Math.max(...values) - size[i] / 2) < 1e-10)
    assert(Math.abs(Math.min(...values) + size[i] / 2) < 1e-10)
  }
  const triplet = (values, k) => values.slice(3 * k, 3 * k + 3)
  for (let i = 0; i < normals.length / 3; i++)
    assert(Math.abs(Math.hypot(...triplet(normals, i)) - 1) < 1e-10)
  const subtract = (a, b) => a.map((n, i) => n - b[i])
  for (let i = 0; i < indices.length; i += 3) {
    const face = indices.slice(i, i + 3)
    const [a, b, c] = face.map((k) => triplet(positions, k))
    const [x, y, z] = subtract(b, a),
      [u, v, w] = subtract(c, a)
    const cross = [y * w - z * v, z * u - x * w, x * v - y * u]
    for (const k of face) {
      const n = triplet(normals, k)
      assert(cross.reduce((d, q, j) => d + q * n[j], 0) > 0, 'outward non-degenerate face')
    }
  }
}

test('Tour box profiles retain physical dimensions, outward winding and unit normals', () => {
  const size = [2, 0.88, 0.79]
  checkBox(size, 0)
  checkBox(size, 0.08)
  checkBox(size, 3)
  checkBox([1, 1, 1], 0.5, 2)
  checkBox([0.012, 1, 0.012], 0.08)
  assert.deepEqual(roundedBox(size, 2), roundedBox(size, 0.395))
  assert.equal(roundedBox(size, 0).indices.length, 36)
})

test('Tour profiles reject invalid sizes and excessive tessellation before allocating', () => {
  for (const size of [[1], [1, 2, 0], [NaN, 1, 2], [-1, 1, 2]])
    assert.throws(() => roundedBox(size, 0.1))
  assert.throws(() => roundedBox([1, 1, 1], Infinity))
  assert.throws(() => roundedBox([1, 1, 1], 0.1, 100000))
})
