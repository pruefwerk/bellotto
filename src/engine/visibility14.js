import { planarPieces } from './boundary.js'
import { spin, area, turn, edges, mix, dist } from './polygon.js'

// Screen coordinates and orthogonal depth form an invertible linear map.
// World vertices travel with the clip vertices so every cut keeps source IDs.
function camera([a, b, z], rotation, view) {
  const [x, y] = spin([a, b], rotation)
  return view === 'plan'
    ? [x, y, z]
    : view === 'section'
      ? [x, -z, y]
      : [(x - y) * Math.sqrt(0.75), (x + y) * 0.5 - z, x + y + z]
}
function plane(p) {
  const a = p[0]
  let b,
    c,
    d = 0
  for (let i = 2; i < p.length; i++) {
    const t = turn(a, p[i - 1], p[i])
    if (t > d) {
      d = t
      b = p[i - 1]
      c = p[i]
    }
  }
  if (!d) throw Error('Degenerate screen face')
  return (q) => a[2] + ((b[2] - a[2]) * turn(a, q, c) + (c[2] - a[2]) * turn(a, b, q)) / d
}
const positive = (p) => p.length > 2 && area(p) > 1e-10
function split(p, line) {
  const inside = [],
    outside = []
  let prev = p.at(-1),
    d = line(prev)
  for (const q of p) {
    const t = line(q)
    if (d * t < 0) {
      const v = mix(prev, q, d / (d - t))
      inside.push(v)
      outside.push(v)
    }
    if (t >= 0) inside.push(q)
    if (t <= 0) outside.push(q)
    prev = q
    d = t
  }
  return [inside, outside]
}
// Compute A \ (projected B intersected with B in front of A). Strips
// remain disjoint. Never split the source for a non-overlapping mask.
function remove(piece, other, owner) {
  if (
    piece.every((q) => q[0] <= other.lo[0]) ||
    piece.every((q) => q[0] >= other.hi[0]) ||
    piece.every((q) => q[1] <= other.lo[1]) ||
    piece.every((q) => q[1] >= other.hi[1]) ||
    piece.every((q) => q[2] > other.hi[2] + 1e-8)
  )
    return [piece]
  let rest = piece
  const strips = []
  for (const line of other.sides) {
    const [a, b] = split(rest, line)
    if (!positive(a)) return [piece]
    if (positive(b)) strips.push(b)
    rest = a
  }
  const delta = (q) => other.depth(q) - q[2]
  const z = rest.map(delta)
  if (Math.max(...z) <= 1e-8) {
    if (Math.min(...z) < -1e-8 || other.order < owner.order) return [piece]
  } else if (Math.min(...z) < -1e-8) {
    const back = split(rest, delta)[1]
    if (positive(back)) strips.push(back)
  }
  return strips
}
export function visibleFragments(
  faces,
  { rotation = 0, view = 'isometric', maxFragments = 100000, maxTests = 2000000 } = {},
) {
  if (
    !Array.isArray(faces) ||
    faces.length > 20000 ||
    !Number.isFinite(rotation) ||
    !['isometric', 'plan', 'section'].includes(view) ||
    ![maxFragments, maxTests].every((x) => Number.isSafeInteger(x) && x > 0)
  )
    throw Error('Invalid visibility input or budget')
  const items = [],
    fragments = [],
    stats = { input: faces.length, projected: 0, tests: 0, hidden: 0, fragments: 0 }
  for (const [order, source] of faces.entries()) {
    const opacity = source.opacity ?? 1
    if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1) throw Error('Invalid opacity')
    if (!opacity) continue
    for (const world of planarPieces(source.p)) {
      const p = world.map((q) => [...camera(q, rotation, view), ...q]),
        signed = area(p)
      if (Math.abs(signed) < 1e-10) continue
      if (signed < 0) p.reverse()
      const bounds = [0, 1, 2].map((k) => p.map((q) => q[k]))
      const sides = edges(p).map(([a, b]) => {
        const len = dist(a, b)
        return (q) => {
          const t = turn(a, b, q) / len
          return Math.abs(t) < 1e-10 ? 0 : t
        }
      })
      items.push({
        order,
        source,
        p,
        signed,
        opacity,
        sides,
        depth: plane(p),
        lo: bounds.map((t) => Math.min(...t)),
        hi: bounds.map((t) => Math.max(...t)),
        masks: [],
      })
      if (items.length > 20000) throw Error('Visibility face budget exceeded')
    }
  }
  stats.projected = items.length
  const sweep = items.slice().sort((a, b) => a.lo[0] - b.lo[0])
  let pairs = 0,
    masks = 0
  for (let i = 0; i < sweep.length; i++) {
    const a = sweep[i]
    for (let j = i + 1; j < sweep.length; j++) {
      const b = sweep[j]
      if (b.lo[0] >= a.hi[0]) break
      if (++pairs > 12000000) throw Error('Visibility sweep budget exceeded')
      if (b.order === a.order || b.lo[1] >= a.hi[1] || b.hi[1] <= a.lo[1]) continue
      if (b.opacity === 1 && b.hi[2] >= a.lo[2] - 1e-8) {
        a.masks.push(b)
        masks++
      }
      if (a.opacity === 1 && a.hi[2] >= b.lo[2] - 1e-8) {
        b.masks.push(a)
        masks++
      }
      if (masks > 3000000) throw Error('Visibility mask budget exceeded')
    }
  }
  for (const a of items) {
    let pieces = [a.p]
    for (const b of a.masks.sort((i, j) => j.lo[2] - i.lo[2])) {
      if (!pieces.length) break
      if ((stats.tests += pieces.length) > maxTests) throw Error('Visibility test budget exceeded')
      pieces = pieces.flatMap((p) => remove(p, b, a))
      if (pieces.length + fragments.length > maxFragments)
        throw Error('Visibility fragment budget exceeded')
    }
    if (!pieces.length) stats.hidden++
    for (const piece of pieces) {
      if (a.signed < 0) piece.reverse()
      if (fragments.length >= maxFragments) throw Error('Visibility fragment budget exceeded')
      fragments.push({
        ...a.source,
        p: piece.map((p) => p.slice(3)),
        screen: piece.map((p) => p.slice(0, 2)),
      })
    }
  }
  stats.fragments = fragments.length
  return { fragments, stats }
}
