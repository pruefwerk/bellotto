import { levelOf } from './tourPlan.js'
import { makeBatch } from './tourBatch.js'
import { fittings } from './tourFittings.js'

// A viewer owns its cache. A content key allows a new document revision to
// reuse unedited levels while excluding channel state, camera and light.
function key(plan, scope, detail) {
  const { attachments, overlays, ...site } = plan.document
  return JSON.stringify([
    detail,
    plan.presentation,
    scope,
    plan.scopes[0].bounds,
    scope.exterior ? site : [site.features, levelOf(plan, scope)],
  ])
}

export function tourCache(stats) {
  const entries = new Map()
  const budget = 48 * 1024 * 1024
  Object.assign(stats, {
    cacheBytes: 0,
    peakCacheBytes: 0,
    cacheHits: 0,
    fixtureHits: 0,
    fixtureBuilds: 0,
    buildMs: 0,
  })
  function remember(id, create) {
    if (entries.has(id)) {
      const entry = entries.get(id)
      entries.delete(id)
      entries.set(id, entry)
      stats.cacheHits++
      return entry.value
    }
    const { value, size } = create()
    const bytes = size + 2 * id.length
    if (bytes <= budget) {
      while (entries.size >= 512 || stats.cacheBytes + bytes > budget) {
        const old = entries.keys().next().value
        stats.cacheBytes -= entries.get(old).bytes
        entries.delete(old)
      }
      entries.set(id, { value, bytes })
      stats.cacheBytes += bytes
      stats.peakCacheBytes = Math.max(stats.peakCacheBytes, stats.cacheBytes)
    }
    return value
  }
  function fixture(item, z, owner, draw, detail) {
    const k = JSON.stringify([owner, detail, z, item])
    if (entries.has(k)) stats.fixtureHits++
    const commands = remember(k, () => {
      stats.fixtureBuilds++
      const value = []
      let size = 0
      const recorder = {}
      for (const method of ['shape', 'box', 'face'])
        recorder[method] = (...args) => {
          size += 320
          if (method === 'shape') {
            const mesh = args[2]
            size += 8 * (mesh.positions.length + mesh.normals.length + mesh.indices.length)
          }
          value.push([method, args])
        }
      fittings(item, z, owner, recorder, detail)
      return { value, size }
    })
    for (const [method, args] of commands) draw[method](...args)
  }
  function get(plan, scope, detail) {
    return remember(key(plan, scope, detail), () => {
      const started = performance.now()
      const value = makeBatch(plan, scope, detail, fixture)
      stats.buildMs += performance.now() - started
      stats.builds++
      const size =
        value.vertices.byteLength +
        value.indices.byteLength +
        value.field.data.byteLength +
        value.ranges.length * 256
      return { value, size }
    })
  }
  return {
    get,
    close() {
      entries.clear()
      stats.cacheBytes = 0
    },
  }
}
