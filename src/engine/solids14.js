import { regionGeometry } from './regions.js'
import { edges, spin, dist } from './polygon.js'
import { inspectSolid } from './boundary.js'
import { booleanSolid } from './solid.js'
const check = (ok, message) => {
  if (!ok) throw Error(message)
}
function audit(faces) {
  if (!faces.length) return faces
  check(faces.length <= 12000, 'Solid face budget exceeded')
  const r = inspectSolid(faces)
  check(r.closed && r.volume > 1e-8, 'Non-manifold or degenerate solid result')
  return faces
}
export function extrudeRegion(region, height, z = 0) {
  check(Number.isFinite(height) && height > 0 && Number.isFinite(z), 'Invalid extrusion')
  const { outer, holes, cells } = regionGeometry(region),
    out = []
  const top = (p) => [...p, z + height],
    base = (p) => [...p, z]
  for (const cell of cells) out.push(cell.map(base).reverse(), cell.map(top))
  for (const p of [outer, ...holes.map((h) => h.slice().reverse())]) {
    for (const [a, b] of edges(p)) out.push([base(a), base(b), top(b), top(a)])
  }
  return audit(out)
}
function dimensions(s) {
  const { radius: r, height: h, kind, center = [0, 0, 0] } = s
  const top = kind === 'cylinder' ? r : kind === 'dome' ? 0 : s.topRadius
  check(
    ['dome', 'cylinder', 'frustum'].includes(kind) &&
      [r, h, top].every(Number.isFinite) &&
      r > 0 &&
      h > 0 &&
      top >= 0 &&
      Array.isArray(center) &&
      center.length === 3 &&
      center.every(Number.isFinite),
    'Invalid surface of revolution',
  )
  return { r, h, top, center }
}
// v parametrises meridian angle on an ellipsoidal cap and height on a cone.
export function revolutionSurface(spec, u, v) {
  const { r, h, top, center } = dimensions(spec)
  check(
    [u, v].every((t) => Number.isFinite(t) && t >= 0 && t <= 1),
    'Invalid surface coordinates',
  )
  const theta = (u === 1 ? 0 : u) * Math.PI * 2,
    phi = (v * Math.PI) / 2,
    dome = spec.kind === 'dome'
  const c = Math.cos(theta),
    s = Math.sin(theta),
    radius = dome ? r * Math.cos(phi) : r + v * (top - r)
  const nz = dome ? r * Math.sin(phi) : r - top,
    nr = dome ? h * Math.cos(phi) : h,
    L = Math.hypot(nr, nz)
  return {
    point: [radius * c, radius * s, dome ? h * Math.sin(phi) : v * h].map((n, i) => n + center[i]),
    normal: [(nr * c) / L, (nr * s) / L, nz / L],
  }
}
export function revolveSolid(spec) {
  const { r, h, top, center } = dimensions(spec),
    tol = spec.tolerance ?? 0.02
  check(Number.isFinite(tol) && tol > 0, 'Expected positive chord tolerance')
  const count = (R, arc) => Math.ceil(arc / (2 * Math.acos(Math.max(-1, 1 - tol / R))))
  const n = Math.max(8, 4 * count(Math.max(r, top), Math.PI / 2))
  const m = spec.kind === 'dome' ? Math.max(3, count(Math.max(h, r), Math.PI / 2)) : 1
  check(n <= 512 && n * m <= 5800, 'Revolution vertex budget exceeded')
  const path = (j) =>
    Array.from({ length: n }, (_, i) => revolutionSurface(spec, i / n, j / m).point)
  let row = path(0)
  const out = [row.slice().reverse()]
  for (let j = 1; j <= m; j++) {
    const next = path(j)
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n
      if (!top && j === m) out.push([row[i], row[k], [center[0], center[1], center[2] + h]])
      else out.push([row[i], row[k], next[k], next[i]])
    }
    row = next
  }
  if (top) out.push(row)
  return audit(out)
}
function separated(a, b) {
  function bounds(faces) {
    const lo = [Infinity, Infinity, Infinity],
      hi = lo.map((n) => -n)
    for (const f of faces)
      for (const p of f)
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], p[k])
          hi[k] = Math.max(hi[k], p[k])
        }
    return { lo, hi }
  }
  const x = bounds(a),
    y = bounds(b)
  return x.hi.some((v, i) => v < y.lo[i] - 1e-7 || y.hi[i] < x.lo[i] - 1e-7)
}
export function evaluateSolid(tree) {
  const operations = [],
    active = new Set()
  let steps = 0
  function evaluate(node, depth) {
    check(
      node && typeof node === 'object' && depth <= 32 && ++steps <= 256 && !active.has(node),
      'Invalid or excessive solid expression',
    )
    active.add(node)
    const { kind } = node
    let faces
    if (kind === 'extrude') faces = extrudeRegion(node.region, node.height, node.z)
    else if (['cylinder', 'frustum', 'dome'].includes(kind)) faces = revolveSolid(node)
    else if (kind === 'transform') {
      const { translation = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1] } = node
      check(
        [translation, rotation, scale].every(
          (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite),
        ) && scale.every((n) => n > 0),
        'Invalid solid transform',
      )
      faces = evaluate(node.input, depth + 1).map((f) =>
        f.map((p) => {
          const v = p.map((n, i) => n * scale[i])
          for (let i = 0; i < 3; i++) {
            const a = (i + 1) % 3,
              b = (i + 2) % 3
            const pair = spin([v[a], v[b]], rotation[i])
            v[a] = pair[0]
            v[b] = pair[1]
          }
          return v.map((n, i) => n + translation[i])
        }),
      )
    } else {
      check(
        ['union', 'intersect', 'subtract', 'xor'].includes(kind) &&
          Array.isArray(node.operands) &&
          node.operands.length >= 2,
        'Expected two or more solid operands',
      )
      faces = evaluate(node.operands[0], depth + 1)
      for (const operand of node.operands.slice(1)) {
        const b = evaluate(operand, depth + 1)
        if (!faces.length || !b.length || separated(faces, b)) {
          faces = kind === 'intersect' ? [] : kind === 'subtract' ? faces : faces.concat(b)
        } else if (kind === 'xor') {
          // Separate closed components can meet along the intersection seam.
          // Reject an ambiguous shared edge rather than claiming watertightness.
          faces = booleanSolid(faces, b, 'subtract').concat(booleanSolid(b, faces, 'subtract'))
        } else faces = booleanSolid(faces, b, kind)
        audit(faces)
      }
    }
    active.delete(node)
    audit(faces)
    operations.push({
      kind,
      faces: faces.length,
      volume: faces.length ? inspectSolid(faces).volume : 0,
    })
    return faces
  }
  const faces = evaluate(tree, 0)
  return { faces, operations, report: faces.length ? inspectSolid(faces) : null }
}
