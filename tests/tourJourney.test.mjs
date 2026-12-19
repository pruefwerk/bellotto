import test from 'node:test'
import assert from 'node:assert/strict'
import { angles, journey, looking } from '../src/tour/tourJourney.js'
test('Ease is monotone and stays on each validated segment, including a half-turn wrap', () => {
  const a = looking([0, 0, 1.5], 3, 0.2, 64),
    b = looking([1, 4, 1.5], -3, -0.4, 55)
  const j = journey(a, b, [a.eye, [1, 0, 1.5], b.eye])
  let last = 0
  for (let i = 0; i <= 500; i++) {
    const p = j.at(i / 500),
      [x, y, z] = p.eye
    assert.equal(z, 1.5)
    assert(x === 1 || y === 0)
    assert(x + y >= last && x + y - last <= (1.81 * j.duration) / 500000)
    assert(Math.abs(angles(p)[0]) >= 2.999)
    last = x + y
  }
  assert.equal(last, 5)
  assert.equal(j.at(0), a)
  assert.equal(j.at(1), b)
})
