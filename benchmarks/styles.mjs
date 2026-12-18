import { styles, createScene, renderEnvelope, junction } from '../src/index.js'
import { residence } from '../examples/spatial.mjs'
import { indigo, orchard } from '../src/styles/stylePacks.js'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
const folder = 'dist/reports/'
const data = residence()
data.features = [{ id: 'tree', kind: 'tree', x: 7, y: 21, width: 2, depth: 2 }]
const base = createScene(data),
  unit = base.openApartment(Object.keys(data.interiors)[0])
const hash = (s) => createHash('sha256').update(s).digest('hex')
const fixtures = {},
  results = []
const report = (xs) => {
  const s = xs.slice().sort((a, b) => a - b)
  return {
    n: s.length,
    median: s[Math.floor(s.length / 2)],
    p95: s[Math.ceil(s.length * 0.95) - 1],
  }
}
for (const style of [...styles, indigo, orchard]) {
  const name = style.name ?? style
  for (const [scene, view] of [
    [base, 'site'],
    [base, 'exploded'],
    [unit, 'floor'],
    [unit, 'isometric'],
  ]) {
    const opts = { view, style, prefix: 'house', aggregate: 'individual' }
    const p = scene.project(opts)
    const key = name + '-' + view
    fixtures[key] = hash(p.svg)
    const times = [],
      updates = [],
      overlays = scene.document().overlays
    for (let n = 0; n < 6; n++) {
      scene.project({ ...opts, style: name === 'graphite' ? 'siteframe' : 'graphite' })
      const at = performance.now()
      const fresh = scene.project(opts)
      times.push(performance.now() - at)
      assert.equal(hash(fresh.svg), fixtures[key])
    }
    const stat = scene.projectionStats()
    for (let i = 0; i < 200; i++) {
      overlays[0].text = String(i)
      const start = performance.now()
      const next = scene.project({ ...opts, overlays })
      updates.push(performance.now() - start)
      assert.equal(next.layers.base, p.layers.base)
    }
    assert.equal(scene.projectionStats().builds, stat.builds)
    assert.equal(scene.projectionStats().reuses - stat.reuses, 200)
    results.push({
      name,
      view,
      bytes: Buffer.byteLength(p.svg),
      switchMs: report(times),
      retainedProjectionMs: report(updates),
      rebuilds: 0,
    })
  }
  fixtures[name + '-envelope'] = hash(renderEnvelope(junction('cross'), { style }).svg)
}
const file = 'tests/fixtures/styles.json'
if (process.argv.includes('--record')) writeFileSync(file, JSON.stringify(fixtures, null, 2))
else assert.deepEqual(fixtures, JSON.parse(readFileSync(file)))
writeFileSync(
  folder + 'style-performance.json',
  JSON.stringify({ platform: process.platform, node: process.version, results }, null, 2),
)
console.log(
  Object.keys(fixtures).length,
  'repeatable SVGs',
  results.length * 200,
  'updates, zero structural rebuilds',
)
// Gross regressions on these fixtures only. Do not treat CI wall time as a latency SLA.
for (const row of results) {
  assert(row.bytes < 4 * 1024 * 1024, row.name + ' ' + row.view + ' exceeds 4 MiB')
  assert(row.retainedProjectionMs.median < 3, row.name + ' ' + row.view + ' median exceeds 3 ms')
}
