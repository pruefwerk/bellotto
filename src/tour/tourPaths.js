import { bounds2, clip, contains, dist, edges, epsilon, mix } from '../engine/polygon.js'
import { roomContains } from '../engine/regions.js'
import { wallSegments } from '../renderers/walls.js'
import { add, sub, unit } from './tourCamera.js'
import { blockers, touchesBarrier, visitor } from './tourStops.js'

export function isClosed(op) {
  return !!(op.closed || op.locked || op.open === false)
}

const normal = ([x, y]) => [-y, x]
const dot2 = (a, b) => a[0] * b[0] + a[1] * b[1]

// In door coordinates, cut each obstacle to the approach strip on both sides
// and subtract its padded span. The square pad conservatively contains the
// round body, including around oblique furniture and projecting wall ends.
function intervals(a, b, solids, radius) {
  const x = unit(sub(b, a)),
    y = normal(x)
  let spans = [[0, dist(a, b)]]
  const depth = 2 * radius + 0.08
  for (const polygon of solids) {
    const local = polygon.map((p) => [dot2(sub(p, a), x), dot2(sub(p, a), y)])
    const strip = clip(
      clip(local, (p) => depth - p[1]),
      (p) => depth + p[1],
    )
    if (!strip.length) continue
    const s = strip.map((p) => p[0])
    const l = Math.min(...s) - radius,
      h = Math.max(...s) + radius
    spans = spans.flatMap(([low, high]) =>
      [
        [low, Math.min(l, high)],
        [Math.max(h, low), high],
      ].filter(([u, v]) => v - u > 1e-6),
    )
    if (!spans.length) break
  }
  return spans
}

// A* over visible pairs. Edges are always swept in full, even between
// neighboring rooms or points on either side of the same doorway.
function shortest(points, hit) {
  const queue = new Set([0]),
    done = new Set()
  const cost = points.map(() => Infinity),
    estimate = points.map((p) => dist(p, points[1])),
    parent = []
  cost[0] = 0
  while (queue.size) {
    let i
    for (const j of queue)
      if (i === undefined || cost[j] + estimate[j] < cost[i] + estimate[i]) i = j
    if (i === 1) {
      const path = []
      for (let j = 1; j !== undefined; j = parent[j]) path.push(points[j].slice())
      return path.reverse()
    }
    queue.delete(i)
    done.add(i)
    for (let j = 1; j < points.length; j++) {
      if (done.has(j)) continue
      const next = cost[i] + dist(points[i], points[j])
      if (next >= cost[j] || next + estimate[j] >= cost[1] || hit(points[i], points[j])) continue
      parent[j] = i
      cost[j] = next
      queue.add(j)
    }
  }
  return null
}

export function navigation(level, options = {}) {
  const body = visitor(options)
  const { radius, height } = body,
    z = level.z + body.eyeHeight
  const solids = level.spaces.flatMap((s) => blockers(s, body).map((b) => b.polygon))
  const portals = [],
    passages = []
  function room(p) {
    if (p[2] < level.z || p[2] > level.z + level.height) return null
    return level.spaces.find((s) => roomContains(s, p))?.id ?? null
  }
  for (const { a, b, other, op, room: owner } of wallSegments(level)) {
    const half = other && other.kind !== 'balcony' ? 0.0525 : 0.08
    const x = unit(sub(b, a)),
      y = normal(x)
    const length = dist(a, b)
    function wall(start, end, t = half) {
      const u = add(a, x, start),
        v = add(a, x, end)
      solids.push([add(u, y, -t), add(v, y, -t), add(v, y, t), add(u, y, t)])
    }
    if (!op) {
      wall(0, length)
      continue
    }
    const portal = { id: op.id, clear: false, intervals: [], rooms: [op.a, op.b] }
    portals.push(portal)
    if (!other || !op.b || owner.kind === 'balcony') portal.reason = 'No adjoining floor'
    else if (['window', 'skylight', 'divider'].includes(op.kind) || isClosed(op))
      portal.reason = 'Closed opening'
    else if (height > Math.min(level.height, op.kind === 'balconyDoor' ? 2.16 : 2.08))
      portal.reason = 'Insufficient headroom'
    else if (length <= 2 * (radius + 0.025)) portal.reason = 'Opening too narrow'
    else if (options.connected && !options.connected(op.a, op.b)) portal.reason = 'No connection'
    if (portal.reason) {
      wall(0, length)
      continue
    }
    wall(0, 0.025, half + 0.009)
    wall(length - 0.025, length, half + 0.009)
    passages.push({ portal, a, b, wall, length, x, y })
  }
  const anchors = []
  for (const { portal, a, b, wall, length, x, y } of passages) {
    portal.intervals = intervals(a, b, solids, radius)
    portal.clear = portal.intervals.length > 0
    if (!portal.clear) {
      portal.reason = 'Approach blocked'
      wall(0, length)
      continue
    }
    for (const [lo, hi] of portal.intervals) {
      const center = add(a, x, (lo + hi) / 2)
      portal.point ??= [...center, z]
      for (const depth of [0, radius + 0.08, -radius - 0.08])
        anchors.push([...add(center, y, depth), z])
    }
  }

  // Cull whole rectangles before testing their edges. Even a long diagonal
  // sweep intersects only a few of the bounds in a furnished apartment.
  const barriers = solids.map((polygon) => {
    const [x, y, w, d] = bounds2(polygon)
    return {
      polygon,
      sides: edges(polygon).map(([a, b]) => ({ a, b })),
      x: x + w / 2,
      y: y + d / 2,
      w: w / 2 + radius + epsilon,
      d: d / 2 + radius + epsilon,
    }
  })
  function hit(p, q) {
    const dx = (q[0] - p[0]) / 2,
      dy = (q[1] - p[1]) / 2
    const x = p[0] + dx,
      y = p[1] + dy
    const w = Math.abs(dx),
      d = Math.abs(dy)
    for (const box of barriers) {
      const u = x - box.x,
        v = y - box.y
      // Separating axes of the segment and the padded rectangle.
      if (
        Math.abs(u) > box.w + w ||
        Math.abs(v) > box.d + d ||
        Math.abs(u * dy - v * dx) > box.w * d + box.d * w
      )
        continue
      for (const edge of box.sides) if (touchesBarrier(p, q, edge.a, edge.b, radius)) return edge
      if (p === q && contains(box.polygon, p)) return box.sides[0]
    }
    return null
  }
  function valid(p) {
    return (
      Array.isArray(p) &&
      p.length === 3 &&
      p.every(Number.isFinite) &&
      Math.abs(p[2] - z) < 1e-6 &&
      level.height >= height &&
      !hit(p, p) &&
      room(p) !== null
    )
  }

  function vertices() {
    const nodes = anchors.slice(0, 600).filter(valid)
    // Every solid is an oriented rectangle. Offset in both local directions
    // to clear its corner, regardless of item rotation or wall bearing.
    for (const poly of solids) {
      for (const [i, p] of poly.entries()) {
        if (nodes.length >= 600) return nodes
        const axis = (j) => unit(sub(p, poly[(i + j) % 4]))
        const q = [...add(p, add(axis(1), axis(3)), radius + 0.01), z]
        if (valid(q) && !nodes.some((v) => dist(v, q) < 0.005)) nodes.push(q)
      }
    }
    return nodes
  }
  let nodes
  function route(from, to) {
    if (!valid(from) || !valid(to)) return null
    if (!hit(from, to)) return [from.slice(), to.slice()]
    nodes ??= vertices()
    return shortest([from, to, ...nodes], hit)
  }

  // Flood the visibility graph from all entrances once. A stop behind an
  // island or sofa is fine if a route around it reaches an open doorway.
  let accessible
  function reachable(id, p) {
    const entries = portals.filter((o) => o.clear && o.rooms.includes(id))
    if (!entries.length) return false
    if (entries.some((o) => !hit(p, o.point))) return true
    if (!accessible) {
      nodes ??= vertices()
      accessible = nodes.filter((q) => anchors.includes(q))
      const remaining = new Set(nodes.slice(accessible.length))
      for (const q of accessible)
        for (const v of remaining) {
          if (!hit(q, v)) {
            accessible.push(v)
            remaining.delete(v)
          }
        }
    }
    return accessible.some((q) => !hit(p, q))
  }

  function slide(eye, [dx, dy]) {
    let p = eye,
      remaining = [dx, dy, 0]
    if (!remaining.every(Number.isFinite) || !valid(eye)) return eye
    for (let i = 0; i < 3 && Math.hypot(...remaining) > 1e-7; i++) {
      const end = add(p, remaining)
      let contact = hit(p, end)
      if (!contact) return valid(end) ? end : p
      // Binary search the first *swept* contact. A thin obstacle can be
      // behind the endpoint even on the first frame after a long pause.
      let lo = 0,
        hi = 1
      for (let j = 0; j < 28; j++) {
        const mid = (lo + hi) / 2,
          edge = hit(p, mix(p, end, mid))
        if (edge) {
          hi = mid
          contact = edge
        } else lo = mid
      }
      p = mix(p, end, lo)
      const { a, b } = contact
      const axis = unit(sub(b, a))
      const nearest = add(a, axis, Math.max(0, Math.min(dist(a, b), dot2(sub(p, a), axis))))
      const n = unit([p[0] - nearest[0], p[1] - nearest[1], 0])
      const rest = sub(end, p)
      remaining = add(rest, n, -dot2(rest, n))
    }
    return valid(p) ? p : eye
  }
  return { route, slide, portals, room, valid, reachable }
}
