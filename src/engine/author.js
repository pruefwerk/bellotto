import { check } from './geometry.js'
import { dist, ring, area } from './polygon.js'
import { inspect } from '../renderers/interior.js'

// Tessellate a signed circular arc with a specified maximum chord error.
export function arcPoints(center, radius, start, sweep, error = 0.01) {
  check(
    Array.isArray(center) &&
      center.length === 2 &&
      [...center, radius, start, sweep, error].every(Number.isFinite) &&
      radius > 0 &&
      error > 0 &&
      Math.abs(sweep) > 0 &&
      Math.abs(sweep) <= 360,
    'Invalid arc',
  )
  const n = Math.max(
    Math.ceil(Math.abs(sweep) / 90),
    Math.ceil((Math.abs(sweep) * Math.PI) / 360 / Math.acos(Math.max(-1, 1 - error / radius))),
  )
  check(n <= 511, 'Arc exceeds vertex budget')
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = ((start + (sweep * i) / n) * Math.PI) / 180
    return [center[0] + radius * Math.cos(t), center[1] + radius * Math.sin(t)]
  })
}
export function snapPoint(point, { grid = 0.05, targets = [], radius = 0.08 } = {}) {
  check(
    [point, ...targets].every(
      (q) => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite),
    ) &&
      Number.isFinite(grid) &&
      grid > 0 &&
      Number.isFinite(radius) &&
      radius >= 0,
    'Invalid snapping options',
  )
  return point.map((n, k) => {
    let best = Math.round(n / grid) * grid,
      distance = Infinity
    for (const p of targets) {
      const d = Math.abs(n - p[k])
      if (d <= radius && d < distance) {
        best = p[k]
        distance = d
      }
    }
    return +best.toFixed(9)
  })
}
// Move a shared plan vertex and all jambs on either incident edge.
// Interior points along an edge retain their fractional position.
export function moveCorner(unit, levelId, roomId, index, target, options) {
  const d = structuredClone(unit),
    l = d.levels.find((l) => l.id === levelId)
  const room = l?.spaces.find((r) => r.id === roomId)
  const p = room?.profile?.points ?? room?.polygon
  check(p && Number.isInteger(index) && p[index], 'Unknown corner')
  const from = p[index],
    to = snapPoint(target, options)
  const ends = []
  for (const r of l.spaces)
    for (const [i, q] of (r.profile?.points ?? r.polygon).entries())
      if (dist(q, from) < 1e-7) {
        const a = r.profile?.points ?? r.polygon
        ends.push(a[(i + 1) % a.length], a[(i + a.length - 1) % a.length])
      }
  function move(q) {
    for (const e of ends) {
      const t = dist(q, from) / dist(from, e)
      if (t <= 1 && Math.abs(dist(q, e) + dist(q, from) - dist(from, e)) < 1e-8)
        return to.map((v, i) => v + (e[i] - v) * t)
    }
    return q
  }
  for (const o of l.openings) {
    o.start = move(o.start)
    o.end = move(o.end)
  }
  for (const r of l.spaces) {
    if (r.profile) {
      r.profile.points = r.profile.points.map(move)
      continue
    }
    const modified = r.polygon.map(move)
    const next = ring(modified)
    check(
      next.length === modified.length && area(modified) > 0,
      'Corner would invert or collapse a room',
    )
    r.polygon = next
  }
  return inspect(d).doc
}
