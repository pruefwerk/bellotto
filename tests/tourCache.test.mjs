import test from 'node:test'
import assert from 'node:assert/strict'
import { apartment, building } from '../src/index.js'
import { compileTour, createTourViewer } from '@pruefwerk/bellotto/tour'
import { readPlan } from '../src/tour/tourPlan.js'
import { tourCache } from '../src/tour/tourCache.js'
import { residence } from '../examples/spatial.mjs'

test('Versioned data replays without DOM and refuses stale poses or unsafe budgets', () => {
  const unit = apartment('studio')
  const p = compileTour(unit, { revision: 2 })
  assert.equal(typeof createTourViewer, 'function')
  assert.deepEqual(readPlan(JSON.parse(JSON.stringify(p))), p)
  const room = p.stops.find((s) => s.roomKind === 'living')
  room.eye[0] += 2
  assert.throws(() => readPlan(p), /stale/)
  assert.throws(() => compileTour(unit, { revision: -1 }), /revision/)
  assert.throws(() => compileTour(unit, { overrides: [] }), /overrides/)
  const site = residence()
  site.features = Array(2001).fill({})
  assert.throws(() => compileTour(site), /budget/)
  unit.levels[0].spaces[0].items = Array(501).fill({})
  assert.throws(() => compileTour(unit), /budget/)
})
test('Legacy buildings have an exterior and no synthetic room or walk', () => {
  const p = compileTour(building('residential'))
  assert.deepEqual(p.modes, ['overview', 'plan'])
  assert.equal(p.scopes.length, 1)
  assert(p.diagnostics.some((x) => x.startsWith('Exterior only')))
})
test('Retain other levels and unchanged fixture chunks across a local edit', () => {
  const doc = residence()
  const [a] = Object.keys(doc.interiors)
  const stats = { builds: 0 },
    cache = tourCache(stats)
  const p = compileTour(doc)
  const first = cache.get(p, p.scopes[1], 'low'),
    second = cache.get(p, p.scopes[2], 'low')
  const sofa = doc.interiors[a].levels[0].spaces
    .flatMap((r) => r.items)
    .find((i) => i.kind === 'sofa')
  sofa.width *= 0.95
  const before = stats.fixtureBuilds
  const next = compileTour(doc, { revision: 1 })
  assert.equal(cache.get(next, next.scopes[2], 'low'), second)
  assert.notEqual(cache.get(next, next.scopes[1], 'low'), first)
  assert.equal(stats.fixtureBuilds - before, 1)
  assert.equal(stats.builds, 3)
  assert(stats.fixtureHits > 0 && stats.peakCacheBytes <= 48 * 1024 * 1024)
  cache.close()
  assert.equal(stats.cacheBytes, 0)
})
