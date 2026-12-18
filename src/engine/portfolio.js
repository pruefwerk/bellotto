import { check, valid } from './geometry.js'
import { rect2, spin, bounds2 } from './polygon.js'

// Keep the input snapshot. Compile only requested buildings. The index is
// deliberately conservative for concave and stepped footprints.
export function portfolio(input, factory, { cacheSize = 8 } = {}) {
  check(input?.version === 2 && input.buildings?.length, 'Expected a v2 site')
  check(
    Number.isInteger(cacheSize) && cacheSize >= 1 && cacheSize <= 1024,
    'Invalid scene cache size',
  )
  const d = structuredClone(input),
    rows = new Map(),
    refs = new Map(),
    cache = new Map()
  let builds = 0,
    hits = 0,
    evictions = 0
  for (const b of d.buildings) {
    check(
      valid(b.id) && b.id !== d.id && !rows.has(b.id) && b.wings?.length,
      'Invalid building index',
    )
    const corners = b.wings.flatMap((w) =>
      rect2(w.x, w.y, w.width, w.depth).map((p) => {
        const [x, y] = spin(p, b.rotation)
        return [b.x + x, b.y + y]
      }),
    )
    const [x, y, w, h] = bounds2(corners)
    check([x, y, w, h].every(Number.isFinite) && w > 0 && h > 0, 'Invalid building bounds')
    rows.set(b.id, {
      building: b,
      x,
      y,
      maxX: x + w,
      maxY: y + h,
      attachments: [],
      overlays: [],
      interiors: {},
      placements: {},
    })
  }
  const owner = (id) => rows.get(id.split('/')[0])
  for (const [id, unit] of Object.entries(d.interiors ?? {})) {
    const r = owner(id)
    check(r && id.includes('/'), 'Unknown apartment building')
    r.interiors[id] = unit
    if (d.placements?.[id]) r.placements[id] = d.placements[id]
  }
  for (const a of d.attachments) {
    check(!refs.has(a.id), 'Duplicate attachment')
    const r = owner(a.anchor.element)
    refs.set(a.id, r)
    r?.attachments.push(a)
  }
  for (const o of d.overlays) {
    const keys = o.via ?? (o.from ? [o.from, o.to] : [o.attachment])
    const r = o.element ? owner(o.element) : refs.get(keys[0])
    if (r && (o.element || keys.every((k) => refs.get(k) === r))) r.overlays.push(o)
  }
  const sorted = [...rows.values()].sort((a, b) => a.x - b.x)
  function visible(rect) {
    check(
      Array.isArray(rect) &&
        rect.length === 4 &&
        rect.every(Number.isFinite) &&
        rect[2] >= rect[0] &&
        rect[3] >= rect[1],
      'Invalid viewport',
    )
    const [x, y, u, v] = rect,
      list = []
    for (const r of sorted) {
      if (r.x > u) break
      if (r.maxX >= x && r.y <= v && r.maxY >= y) list.push(r.building.id)
    }
    return list
  }
  function scene(id) {
    const r = rows.get(id)
    check(r, 'Unknown building')
    let s = cache.get(id)
    if (s) {
      hits++
      cache.delete(id)
    } else {
      s = factory({
        version: 2,
        id: d.id,
        name: r.building.name,
        features: [],
        buildings: [r.building],
        attachments: r.attachments,
        overlays: r.overlays,
        interiors: r.interiors,
        placements: r.placements,
      })
      builds++
      if (cache.size === cacheSize) {
        cache.delete(cache.keys().next().value)
        evictions++
      }
    }
    cache.set(id, s)
    return s
  }
  // Only hot buildings get compiled. The remaining candidates are cheap
  // plan rectangles. A stable priority prevents flicker on equal distances.
  function viewport(rect, { pixelsPerMetre = 1, limit = cacheSize, minPixels = 32, focus } = {}) {
    check(
      Number.isFinite(pixelsPerMetre) &&
        pixelsPerMetre > 0 &&
        Number.isInteger(limit) &&
        limit >= 0 &&
        limit <= cacheSize &&
        Number.isFinite(minPixels) &&
        minPixels >= 0,
      'Invalid viewport budget',
    )
    const [a, b, x, y] = rect
    const candidates = visible(rect).map((id) => {
      const r = rows.get(id),
        size = Math.max(r.maxX - r.x, r.maxY - r.y) * pixelsPerMetre
      const distance = Math.hypot((a + x - r.x - r.maxX) / 2, (b + y - r.y - r.maxY) / 2)
      return { id, bounds: [r.x, r.y, r.maxX, r.maxY], size, distance }
    })
    candidates.sort(
      (r, s) =>
        (s.id === focus) - (r.id === focus) || r.distance - s.distance || r.id.localeCompare(s.id),
    )
    let count = 0
    return candidates.map((r) => {
      const full = (r.id === focus || r.size >= minPixels) && count < limit
      if (full) count++
      return { ...r, detail: full ? 'full' : 'overview', scene: full ? scene(r.id) : undefined }
    })
  }
  return Object.freeze({
    visible,
    viewport,
    scene,
    clear: () => cache.clear(),
    stats: () => ({ buildings: rows.size, resident: cache.size, builds, hits, evictions }),
  })
}
