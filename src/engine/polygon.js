export const epsilon = 1e-7
export const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
export const edges = (p) => p.map((a, i) => [a, p[(i + 1) % p.length]])
// Translate before summation to avoid cancellation for small polygons at large offsets.
export const area = (p) =>
  p.length < 3 ? 0 : edges(p).reduce((s, [a, b]) => s + turn(p[0], a, b), 0) / 2
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
export function bounds2(p) {
  const x = p.map((a) => a[0]),
    y = p.map((a) => a[1]),
    l = Math.min(...x),
    t = Math.min(...y)
  return [l, t, Math.max(...x) - l, Math.max(...y) - t]
}
export const rect2 = (x, y, w, d) => [
  [x, y],
  [x + w, y],
  [x + w, y + d],
  [x, y + d],
]
export function spin([x, y], deg) {
  const a = (deg * Math.PI) / 180
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]
}
// Tolerance is expressed in coordinate units, rather than multiplied areas.
const side = (a, b, c) => {
  const length = dist(a, b)
  if (length <= epsilon) return 0
  const t = turn(a, b, c) / length
  return Math.abs(t) <= epsilon ? 0 : Math.sign(t)
}
const on = (a, b, c) =>
  side(a, b, c) === 0 &&
  c[0] >= Math.min(a[0], b[0]) - epsilon &&
  c[0] <= Math.max(a[0], b[0]) + epsilon &&
  c[1] >= Math.min(a[1], b[1]) - epsilon &&
  c[1] <= Math.max(a[1], b[1]) + epsilon
const crossing = (a, b, c, d) =>
  side(a, b, c) * side(a, b, d) === -1 && side(c, d, a) * side(c, d, b) === -1
export function contains(p, q, border = true) {
  let hit = false
  for (const [a, b] of edges(p)) {
    if (on(a, b, q)) return border
    if (
      a[1] > q[1] !== b[1] > q[1] &&
      q[0] < ((b[0] - a[0]) * (q[1] - a[1])) / (b[1] - a[1]) + a[0]
    )
      hit = !hit
  }
  return hit
}
export function ring(points) {
  if (
    !Array.isArray(points) ||
    points.length > 512 ||
    !points.every(
      (q) =>
        Array.isArray(q) &&
        q.length === 2 &&
        q.every((n) => Number.isFinite(n) && Math.abs(n) < 1e6),
    )
  )
    throw Error('Invalid polygon coordinates')
  const p = points.map((a) => [...a])
  if (p.length > 2 && dist(p[0], p.at(-1)) < epsilon) p.pop()
  if (p.length < 3 || Math.abs(area(p)) < epsilon) throw Error('Degenerate polygon')
  const es = edges(p)
  es.forEach(([a, b], i) => {
    if (dist(a, b) < epsilon) throw Error('Zero-length edge')
    const c = p[(i + 2) % p.length]
    if (side(a, b, c) === 0 && (on(a, b, c) || on(b, c, a))) throw Error('Backtracking edge')
    for (let j = i + 1; j < es.length; j++) {
      if (j === i + 1 || (!i && j === es.length - 1)) continue
      const [c, d] = es[j]
      if (crossing(a, b, c, d) || on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b))
        throw Error('Self-intersecting polygon')
    }
  })
  return area(p) > 0 ? p : p.reverse()
}
export function triangles(points) {
  const p = ring(points),
    out = []
  while (p.length > 3) {
    const n = p.length
    for (let i = 0; i < n; i++) {
      const a = p[(i + n - 1) % n],
        b = p[i],
        c = p[(i + 1) % n]
      if (Math.abs(turn(a, b, c)) < epsilon) {
        p.splice(i, 1)
        break
      }
      if (
        turn(a, b, c) > 0 &&
        !p.some(
          (q) =>
            q !== a &&
            q !== b &&
            q !== c &&
            turn(a, b, q) >= -epsilon &&
            turn(b, c, q) >= -epsilon &&
            turn(c, a, q) >= -epsilon,
        )
      ) {
        out.push([a, b, c])
        p.splice(i, 1)
        break
      }
    }
    if (n === p.length) throw Error('Cannot triangulate polygon')
  }
  return [...out, p]
}
export function clip(p, fn) {
  const out = []
  for (const [a, b] of edges(p)) {
    const snap = (v) => (Math.abs(v) <= epsilon ? 0 : v)
    const x = snap(fn(a)),
      y = snap(fn(b))
    if (x >= 0) out.push(a)
    if (x * y < 0) out.push(mix(a, b, x / (x - y)))
  }
  return out
}
export function intersectionArea(a, b) {
  let sum = 0
  const bb = triangles(b)
  for (const t of triangles(a))
    for (const s of bb) {
      let p = t
      for (const [u, v] of edges(s)) p = clip(p, (q) => turn(u, v, q))
      if (p.length > 2) sum += Math.abs(area(p))
    }
  return sum
}
export function shared(a, b, c, d) {
  if (dist(a, b) <= epsilon || dist(c, d) <= epsilon || side(a, b, c) !== 0 || side(a, b, d) !== 0)
    return null
  const axis = Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]) ? 0 : 1
  const t = (q) => (q[axis] - a[axis]) / (b[axis] - a[axis])
  const lo = Math.max(0, Math.min(t(c), t(d))),
    hi = Math.min(1, Math.max(t(c), t(d)))
  return (hi - lo) * dist(a, b) > epsilon ? [mix(a, b, lo), mix(a, b, hi)] : null
}
