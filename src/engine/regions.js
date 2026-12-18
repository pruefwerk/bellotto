// Circular segments are stored as signed bulges, tan(sweep/4). Polygon
// approximations are generated only for consumers that need linear edges.
import {
  area,
  ring,
  dist,
  turn,
  edges,
  mix,
  contains,
  intersectionArea,
  spin,
  triangles,
  epsilon,
} from './polygon.js'
const requireValue = (ok, msg) => {
  if (!ok) throw Error(msg)
}
const tau = Math.PI * 2
const samePoint = (a, b) => dist(a, b) < epsilon
function segment(a, b, bulge) {
  const chord = dist(a, b)
  requireValue(chord > epsilon && Number.isFinite(bulge), 'Invalid curve segment')
  if (!bulge) return { a, b, bulge, length: chord, sweep: 0, extra: 0 }
  const k = (1 - bulge * bulge) / (4 * bulge)
  const center = [(a[0] + b[0]) / 2 - (b[1] - a[1]) * k, (a[1] + b[1]) / 2 + (b[0] - a[0]) * k]
  const sweep = 4 * Math.atan(bulge),
    radius = dist(a, center),
    start = Math.atan2(a[1] - center[1], a[0] - center[0])
  requireValue(
    Number.isFinite(radius) && radius < 1e10 && Math.abs(sweep) < tau,
    'Invalid arc radius or sweep',
  )
  return {
    a,
    b,
    bulge,
    center,
    start,
    radius,
    sweep,
    length: Math.abs(sweep) * radius,
    extra: (radius * radius * (sweep - Math.sin(sweep))) / 2,
  }
}
function at(s, t) {
  if (t === 0) return [...s.a]
  if (t === 1) return [...s.b]
  if (!s.sweep) return mix(s.a, s.b, t)
  const a = s.start + t * s.sweep
  return [s.center[0] + s.radius * Math.cos(a), s.center[1] + s.radius * Math.sin(a)]
}
function parameter(s, theta) {
  const delta = (theta - s.start) * Math.sign(s.sweep)
  return (((delta % tau) + tau) % tau) / Math.abs(s.sweep)
}
function describe(loop) {
  const raw = Array.isArray(loop) ? { points: loop } : loop
  requireValue(
    Array.isArray(raw?.points) &&
      raw.points.length <= 513 &&
      raw.points.every(
        (q) =>
          Array.isArray(q) &&
          q.length === 2 &&
          q.every((n) => Number.isFinite(n) && Math.abs(n) < 1e6),
      ),
    'Invalid profile coordinates',
  )
  let points = raw.points.map((p) => [...p])
  if (points.length >= 3 && samePoint(points[0], points.at(-1))) points.pop()
  const b = raw.bulges ?? points.map(() => 0)
  requireValue(
    points.length >= 2 && points.length <= 512 && Array.isArray(b) && b.length === points.length,
    'Invalid bulge count',
  )
  const segments = edges(points).map(([p, q], i) => segment(p, q, b[i]))
  const signed = area(points) + segments.reduce((n, s) => n + s.extra, 0)
  requireValue(Math.abs(signed) > epsilon, 'Degenerate profile')
  return { segments, signed, length: segments.reduce((n, s) => n + s.length, 0) }
}
export function circleProfile(center, radius) {
  requireValue(
    Array.isArray(center) &&
      center.length === 2 &&
      center.every(Number.isFinite) &&
      Number.isFinite(radius) &&
      radius > 0,
    'Invalid circle',
  )
  const [x, y] = center
  return {
    points: [
      [x + radius, y],
      [x, y + radius],
      [x - radius, y],
      [x, y - radius],
    ],
    bulges: Array(4).fill(Math.SQRT2 - 1),
  }
}
export function profileGeometry(loop, tolerance = 0.005) {
  const { segments, signed, length } = describe(loop)
  requireValue(Number.isFinite(tolerance) && tolerance > 0, 'Expected positive chord tolerance')
  if (segments.some((s) => s.sweep)) checkArcs(segments)
  const path = []
  for (const s of segments) {
    const n = s.sweep
      ? Math.max(
          Math.ceil(Math.abs(s.sweep) / (Math.PI / 2)),
          Math.ceil(Math.abs(s.sweep) / (2 * Math.acos(Math.max(-1, 1 - tolerance / s.radius)))),
        )
      : 1
    requireValue(n <= 512, 'Curve vertex budget exceeded')
    const parameters = Array.from({ length: n }, (_, i) => i / n)
    // Include all extrema so model bounds are independent of tessellation.
    if (s.sweep)
      for (let k = 0; k < 4; k++) {
        const t = parameter(s, (k * Math.PI) / 2)
        if (
          t > 0 &&
          t < 1 &&
          !parameters.some((q) => Math.abs(t - q) * s.length < epsilon) &&
          (1 - t) * s.length > epsilon
        )
          parameters.push(t)
      }
    for (const t of parameters.sort((a, b) => a - b)) path.push(at(s, t))
    requireValue(path.length <= 512, 'Curve vertex budget exceeded')
  }
  return { polygon: ring(path), length, area: Math.abs(signed), signedArea: signed, segments }
}
export function wallSurface(loop, edge, u, v, height) {
  const { segments, signed } = describe(loop),
    s = segments[edge]
  requireValue(
    Number.isInteger(edge) &&
      s &&
      [u, v].every((n) => Number.isFinite(n) && n >= 0 && n <= 1) &&
      Number.isFinite(height) &&
      height > 0,
    'Invalid wall coordinates',
  )
  const theta = s.start + u * s.sweep
  const tangent = s.sweep
    ? [-Math.sin(theta) * Math.sign(s.sweep), Math.cos(theta) * Math.sign(s.sweep)]
    : s.b.map((x, i) => (x - s.a[i]) / s.length)
  const sign = Math.sign(signed)
  return {
    point: [...at(s, u), v * height],
    normal: [sign * tangent[1], -sign * tangent[0], 0],
    tangent: [...tangent, 0],
    area: s.length * height,
  }
}
export function profilePath(loop, project, scale) {
  const { segments } = describe(loop)
  let d = 'M' + project(segments[0].a)
  for (const s of segments)
    d += s.sweep
      ? 'A' +
        s.radius * scale +
        ' ' +
        s.radius * scale +
        ' 0 ' +
        (Math.abs(s.sweep) > Math.PI ? 1 : 0) +
        ' ' +
        (s.sweep > 0 ? 1 : 0) +
        ' ' +
        project(s.b)
      : 'L' + project(s.b)
  return d + 'Z'
}
export function transformLoop(loop, fn, mirror = false) {
  if (Array.isArray(loop)) return loop.map(fn)
  return {
    ...loop,
    points: loop.points.map(fn),
    ...(loop.bulges ? { bulges: loop.bulges.map((v) => (mirror ? -v : v)) } : {}),
  }
}
export function holesOf(s) {
  return (s.holes ?? []).map((loop) =>
    Array.isArray(loop) ? loop : profileGeometry(loop, s.tolerance).polygon,
  )
}
// Split a circular edge into monotone arcs for horizontal ray crossing.
// Classify points directly on the retained curve before applying parity.
export function profileContains(loop, q, border = true) {
  if (Array.isArray(loop)) return contains(loop, q, border)
  const { segments } = describe(loop)
  let inside = false
  for (const s of segments) {
    const { a, b } = s
    if (samePoint(a, q) || samePoint(b, q)) return border
    if (!s.sweep) {
      if (
        Math.abs(turn(a, b, q)) <= epsilon * s.length &&
        [0, 1].every(
          (i) => q[i] >= Math.min(a[i], b[i]) - epsilon && q[i] <= Math.max(a[i], b[i]) + epsilon,
        )
      )
        return border
      if (
        a[1] > q[1] !== b[1] > q[1] &&
        q[0] < ((b[0] - a[0]) * (q[1] - a[1])) / (b[1] - a[1]) + a[0]
      )
        inside = !inside
      continue
    }
    const [x, y] = s.center
    if (
      Math.abs(dist(q, s.center) - s.radius) < epsilon &&
      parameter(s, Math.atan2(q[1] - y, q[0] - x)) <= 1
    )
      return border
    const t = [0, 1]
    for (const a of [Math.PI / 2, Math.PI * 1.5]) {
      const u = parameter(s, a)
      if (u > 1e-12 && u < 1 - 1e-12) t.push(u)
    }
    t.sort((a, b) => a - b)
    for (let i = 1; i < t.length; i++) {
      const l = t[i - 1],
        r = t[i]
      if (at(s, l)[1] > q[1] === at(s, r)[1] > q[1]) continue
      const sign = Math.sign(Math.cos(s.start + (l + r) * 0.5 * s.sweep))
      if (x + sign * Math.sqrt(Math.max(0, s.radius ** 2 - (q[1] - y) ** 2)) > q[0])
        inside = !inside
    }
  }
  return inside
}
function onArc(s, p) {
  return (
    samePoint(s.a, p) ||
    samePoint(s.b, p) ||
    parameter(s, Math.atan2(p[1] - s.center[1], p[0] - s.center[0])) <= 1
  )
}
// Check true intersections even where two approximating chords miss a tangency.
function arcContacts(s, t) {
  if (!s.sweep) return arcContacts(t, s)
  const [x, y] = s.center,
    r = s.radius
  if (!t.sweep) {
    const dx = (t.b[0] - t.a[0]) / t.length,
      dy = (t.b[1] - t.a[1]) / t.length
    const h = (x - t.a[0]) * dx + (y - t.a[1]) * dy
    const d = Math.abs((x - t.a[0]) * dy - (y - t.a[1]) * dx)
    if (d > r + epsilon) return []
    const k = Math.sqrt(Math.max(0, r * r - d * d))
    return [h - k, h + k]
      .filter((v) => v >= -epsilon && v <= t.length + epsilon)
      .map((v) => [t.a[0] + dx * v, t.a[1] + dy * v])
      .filter((q) => onArc(s, q))
  }
  const d = dist(s.center, t.center),
    R = t.radius
  if (d > r + R + epsilon || d < Math.abs(r - R) - epsilon) return []
  if (d < epsilon)
    return [s.a, s.b, t.a, t.b, at(s, 0.5), at(t, 0.5)].filter((p) => onArc(s, p) && onArc(t, p))
  const k = (d * d + r * r - R * R) / (2 * d),
    h = Math.sqrt(Math.max(0, r * r - k * k))
  const dx = (t.center[0] - x) / d,
    dy = (t.center[1] - y) / d
  return [h, -h]
    .map((v) => [x + k * dx + v * dy, y + k * dy - v * dx])
    .filter((p) => onArc(s, p) && onArc(t, p))
}
function checkArcs(a, b = a) {
  for (let i = 0; i < a.length; i++) {
    const s = a[i]
    for (let j = b === a ? i + 1 : 0; j < b.length; j++) {
      const t = b[j]
      if (!s.sweep && !t.sweep) continue
      for (const p of arcContacts(s, t)) {
        if (
          a === b &&
          ((i + 1 === j && samePoint(s.b, p)) ||
            (i === 0 && j === a.length - 1 && samePoint(s.a, p)))
        )
          continue
        throw Error('Crossing or touching curved boundaries')
      }
    }
  }
}

export function roomContains(r, p, border = true) {
  return (
    profileContains(r.profile ?? r.polygon, p, border) &&
    !(r.holes ?? []).some((h) => profileContains(h, p, !border))
  )
}
export function roomOverlap(a, b) {
  const overlap = intersectionArea(a.polygon, b.polygon)
  if (overlap < 1e-10) return 0
  let n = overlap
  for (const h of holesOf(a)) {
    n -= intersectionArea(h, b.polygon)
    for (const k of holesOf(b)) n += intersectionArea(h, k)
  }
  for (const k of holesOf(b)) n -= intersectionArea(k, a.polygon)
  return Math.max(0, n)
}
function touches(a, b) {
  const on = (p, u, v) =>
    Math.abs(turn(u, v, p)) <= epsilon * dist(u, v) &&
    p.every((x, i) => x >= Math.min(u[i], v[i]) - epsilon && x <= Math.max(u[i], v[i]) + epsilon)
  for (const [p, q] of edges(a))
    for (const [u, v] of edges(b)) {
      if (on(p, u, v) || on(q, u, v) || on(u, p, q) || on(v, p, q)) return true
      if (turn(p, q, u) * turn(p, q, v) < 0 && turn(u, v, p) * turn(u, v, q) < 0) return true
    }
  return false
}
// Vertical decomposition yields disjoint convex cells even when a vertical
// line crosses multiple concavities. No artificial bridges join hole vertices.
export function regionCells(r) {
  const holes = holesOf(r)
  if (!holes.length) return triangles(r.polygon)
  const rings = [r.polygon, ...holes],
    es = rings.flatMap(edges).filter(([a, b]) => Math.abs(a[0] - b[0]) > 1e-10)
  const xs = [...new Set(rings.flat().map((p) => p[0]))].sort((a, b) => a - b),
    cells = []
  const y = ([a, b], x) => a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])
  for (let i = 1; i < xs.length; i++) {
    const l = xs[i - 1],
      h = xs[i],
      m = (l + h) / 2
    if (h - l < 1e-10) continue
    const lines = es.filter(([a, b]) => a[0] > m !== b[0] > m).sort((a, b) => y(a, m) - y(b, m))
    requireValue(lines.length % 2 === 0, 'Open cross section')
    for (let j = 0; j < lines.length; j += 2) {
      const a = lines[j],
        b = lines[j + 1]
      const quad = [
        [l, y(a, l)],
        [h, y(a, h)],
        [h, y(b, h)],
        [l, y(b, l)],
      ]
      const p = quad.filter((v, k) => !samePoint(v, quad[(k + 3) % 4]))
      if (area(p) > 1e-9) cells.push(p)
      requireValue(cells.length <= 8192, 'Region cell budget exceeded')
    }
  }
  const expected = area(r.polygon) - holes.reduce((n, h) => n + Math.abs(area(h)), 0)
  requireValue(
    cells.length &&
      Math.abs(cells.reduce((n, p) => n + area(p), 0) - expected) <
        1e-6 + Math.abs(expected) * 1e-9,
    'Region area mismatch',
  )
  return cells
}
export function normalizeRegion(r) {
  const outer = r.profile ? profileGeometry(r.profile, r.tolerance) : null
  r.polygon = outer?.polygon ?? ring(r.polygon)
  const holes = r.holes ?? [],
    checked = [],
    loops = [r.profile ?? r.polygon]
  requireValue(Array.isArray(holes) && holes.length <= 64, 'Invalid room holes')
  let total = outer?.area ?? area(r.polygon),
    count = r.polygon.length
  for (const [i, h] of holes.entries()) {
    const profile = Array.isArray(h) ? null : profileGeometry(h, r.tolerance)
    const p = profile?.polygon ?? ring(h)
    requireValue((count += p.length) <= 2048, 'Room vertex budget exceeded')
    requireValue(
      profileContains(r.profile ?? r.polygon, p[0], false) &&
        contains(r.polygon, p[0], false) &&
        !touches(r.polygon, p),
      'Hole outside or touching boundary',
    )
    for (const other of checked)
      requireValue(
        !touches(p, other) && !contains(p, other[0]) && !contains(other, p[0]),
        'Intersecting or nested holes',
      )
    for (const loop of loops) {
      if (!Array.isArray(loop) || profile)
        checkArcs(describe(loop).segments, describe(profile ? h : p).segments)
    }
    loops.push(profile ? h : p)
    if (!profile) holes[i] = p
    checked.push(p)
    total -= profile?.area ?? area(p)
  }
  requireValue(total > epsilon, 'Empty room region')
  return total
}
export function regionGeometry(input) {
  const r = structuredClone(input),
    netArea = normalizeRegion(r)
  return { outer: r.polygon, holes: holesOf(r), netArea, cells: regionCells(r) }
}
