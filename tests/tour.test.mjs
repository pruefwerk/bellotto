import test from 'node:test'
import assert from 'node:assert/strict'
import { apartment, createScene, createSpatialIndex } from '../src/index.js'
import { residence } from '../examples/spatial.mjs'
import { compileTour, transform } from '../src/tour/tourPlan.js'
import { perspective, sub, add } from '../src/tour/tourCamera.js'
import { makeBatch, intersect, stride } from '../src/tour/tourBatch.js'
test('Plans work across site, isolated and placed units', () => {
  const d = residence(),
    key = Object.keys(d.interiors)[1]
  d.buildings[0].rotation = 23
  d.buildings[0].x += 10000
  d.placements[key] = { x: 14.1, y: 11.96, rotation: 180 }
  const plan = compileTour(createScene(d), { apartment: key })
  const spatial = createSpatialIndex(d)
  assert.equal(plan.stops.filter((s) => s.kind === 'room').length, 30)
  assert.deepEqual(plan, JSON.parse(JSON.stringify(plan)))
  for (const scope of plan.scopes.slice(1)) {
    const local = [0.375, 4.8, 1.2]
    const world = transform(scope, local)
    assert.ok(Math.hypot(...sub(world, spatial.unitToWorld(scope.apartment, local))) < 1e-6)
    assert.ok(Math.hypot(...sub(local, transform(scope, world, true))) < 1e-6)
  }
  assert.throws(() => compileTour(apartment(), { overrides: { missing: {} } }))
  assert.throws(() => compileTour(d, { apartment: 'stale' }))
})
test('Projection, ray and indexed owners agree at DPR 1 and 2', () => {
  const p = compileTour(apartment('studio')),
    s = p.scopes[0],
    m = makeBatch(p, s)
  assert(
    m.vertices.every(Number.isFinite) && m.indices.every((i) => i < m.vertices.length / stride),
  )
  const view = p.stops.find((s) => s.name === 'Living')
  for (const dpr of [1, 2]) {
    const c = perspective(view, 800 * dpr, 600 * dpr, s.bounds)
    const xy = [470 * dpr, 280 * dpr],
      dir = c.ray(...xy),
      q = c.project(add(c.eye, dir, 2))
    assert(Math.hypot(q[0] - xy[0], q[1] - xy[1]) < 0.001)
    assert.equal(c.project(add(c.eye, dir, -1)), null)
    const hit = intersect(m, c.eye, c.ray(400 * dpr, 300 * dpr), true)
    assert.ok(hit?.element)
  }
})
