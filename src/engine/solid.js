import { stack, plate } from './layout.js'
import {
  triangles,
  edges,
  clip,
  mix,
  area,
  turn,
  epsilon,
  ring,
  bounds2,
  rect2,
  spin,
} from './polygon.js'
import { planarPieces, inspectSolid, roofNetwork } from './boundary.js'
const sub = (a, b) => a.map((x, i) => x - b[i])
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0)
const cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u]
export function face(p, tag) {
  for (let i = 1; i < p.length - 1; i++) {
    const n = cross(sub(p[i], p[0]), sub(p[i + 1], p[0])),
      l = Math.hypot(...n)
    if (l > epsilon) {
      const normal = n.map((v) => v / l)
      return { p, normal, k: dot(normal, p[0]), tag }
    }
  }
}
function split(plane, f) {
  const fn = (q) => dot(plane.normal, q) - plane.k,
    ds = f.p.map(fn)
  const pos = ds.some((d) => d > epsilon),
    neg = ds.some((d) => d < -epsilon)
  if (pos && neg)
    return [
      face(clip(f.p, fn), f.tag),
      face(
        clip(f.p, (q) => -fn(q)),
        f.tag,
      ),
    ].map((q) => q && { ...q, owner: f.owner })
  if (pos) return [f]
  if (neg) return [null, f]
  return [null, null, f]
}
// A convex curved mesh can place every supporting plane on a single
// branch. An explicit stack keeps that depth independent of JS call limits.
function partition(fs) {
  if (!fs.length) return null
  const root = {},
    stack = [[root, fs]]
  let budget = 18000000
  while (stack.length) {
    const [node, list] = stack.pop(),
      plane = list[0],
      a = [],
      b = [],
      on = []
    if ((budget -= list.length) < 0) throw Error('Partition work budget exceeded')
    for (const f of list) {
      const [u, v, w] = split(plane, f)
      if (u) a.push(u)
      if (v) b.push(v)
      if (w) on.push(w)
    }
    node.plane = plane
    node.on = on
    if (b.length) stack.push([(node.minus = {}), b])
    if (a.length) stack.push([(node.plus = {}), a])
  }
  return root
}
function outside(f, t, keep) {
  const stack = [[f, t]],
    out = []
  let budget = 250000
  while (stack.length) {
    const [piece, node] = stack.pop()
    if (!node) {
      out.push(piece)
      continue
    }
    if (--budget < 0) throw Error('Boolean clipping budget exceeded')
    const [a, b, on] = split(node.plane, piece)
    if (on) {
      if (keep && dot(piece.normal, node.plane.normal) > 0) stack.push([piece, node.plus])
      else if (node.minus) stack.push([piece, node.minus])
    } else {
      if (b && node.minus) stack.push([b, node.minus])
      if (a) stack.push([a, node.plus])
    }
  }
  return out
}
function union(a, b) {
  if (!a.length) return b
  const ta = partition(a),
    tb = partition(b)
  return [...a.flatMap((f) => outside(f, tb, true)), ...b.flatMap((f) => outside(f, ta, false))]
}
export function unionSolids(solids) {
  let result = []
  for (const solid of solids) {
    if (!Array.isArray(solid) || !solid.length) throw Error('Empty shell')
    const pieces = solid.flatMap(planarPieces)
    const check = inspectSolid(pieces)
    if (!check.closed) throw Error('Expected a closed consistently oriented shell')
    if (Math.abs(check.volume) < epsilon) throw Error('Shell volume is zero')
    const fs = pieces.map((p) => {
      if (check.volume < 0) p = p.slice().reverse()
      if (
        !Array.isArray(p) ||
        !p.every((q) => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite))
      )
        throw Error('Invalid face')
      const f = face(p, 'solid')
      if (!f) throw Error('Degenerate face')
      return f
    })
    result = union(result, fs)
  }
  return result.map((f) => f.p)
}
export function shell(wing, owner) {
  if (wing.model.floors.some((f) => f.plate)) {
    let z = wing.z
    const slabs = wing.model.floors.map((f, i) => {
      const part = shell(
        {
          ...wing,
          roofCuts: undefined,
          z,
          footprint: plate(wing, f),
          roof: i === wing.model.floors.length - 1 ? wing.roof : 'flat',
          model: { floors: [{ height: f.height }] },
        },
        owner,
      )
      z += f.height ?? 3
      return part
    })
    return cutRoof(
      slabs.reduce((a, b) => union(a, b), []),
      wing,
      owner,
    )
  }
  const { width: w, depth: d, z } = wing
  const top = z + stack(wing.model.floors)
  const poly = ring(wing.footprint ?? rect2(0, 0, w, d))
  const [x0, y0, width, depth] = bounds2(poly)
  const alongY = wing.roofAxis === 'y'
  const span = alongY ? width : depth
  const across = (q) => (alongY ? (q[0] - x0) / width : (q[1] - y0) / depth)
  const rise = Math.min(8, (Math.tan((wing.pitch * Math.PI) / 180) * span) / 2)
  const transform = ([x, y, h]) => {
    const [u, v] = spin([x + wing.x, y + wing.y], owner.rotation)
    return [u + owner.x, v + owner.y, h]
  }
  const fs = []
  const push = (p, k) => {
    const f = face(p.map(transform), k)
    if (f) fs.push({ ...f, owner: wing.id })
  }
  const cap = wing.roof
  const heights = (q) => {
    const u = alongY ? (q[1] - y0) / depth : (q[0] - x0) / width,
      v = across(q)
    const hip = Math.min(2 * u, 2 - 2 * u)
    switch (cap) {
      case 'gabled':
        return [2 * v, 2 - 2 * v]
      case 'pitched':
        return [2 * v, 2 - 2 * v, 4 * u, 4 - 4 * u]
      case 'halfHip':
        return [2 * v, 2 - 2 * v, 0.55 + 2 * u, 2.55 - 2 * u]
      case 'mansard':
        return [4 * v, 4 - 4 * v, 6 * u, 6 - 6 * u, 1]
      case 'shed':
        return [1 - v]
      case 'butterfly':
        return [2 * v - 1, 1 - 2 * v]
      default:
        return [0]
    }
  }
  const pieces = cap === 'sawtooth' ? [0, 0.68 / 3, 1 / 3, 1.68 / 3, 2 / 3, 2.68 / 3, 1] : [0, 1]
  function tiles(p, fn) {
    if (cap === 'sawtooth') {
      for (let i = 1; i < pieces.length; i++) {
        const low = pieces[i - 1],
          hi = pieces[i],
          v = across
        const sub = clip(
          clip(p, (q) => v(q) - low),
          (q) => hi - v(q),
        )
        fn(sub, (q) => (0.41 * (i % 2 ? v(q) - low : hi - v(q))) / (hi - low))
      }
    } else
      heights(p[0]).forEach((_, i) => {
        let cell = p
        for (let j = 0; j < heights(p[0]).length; j++)
          if (j !== i)
            cell = clip(
              cell,
              (q) => (heights(q)[j] - heights(q)[i]) * (cap === 'butterfly' ? -1 : 1),
            )
        fn(cell, (q) => heights(q)[i])
      })
  }
  for (const t of triangles(poly)) {
    push(t.map((q) => [...q, z]).reverse(), 'base')
    tiles(t, (p, h) => {
      if (p.length > 2)
        push(
          p.map((q) => [...q, top + h(q) * rise]),
          'roof',
        )
    })
  }
  for (const [a, b] of edges(poly)) {
    const start = [...a, z],
      end = [...b, z]
    const wall = [start, end, [...b, top + rise + 1], [...a, top + rise + 1]]
    tiles(wall, (p, h) => {
      const f = clip(p, (q) => top + h(q) * rise - q[2])
      if (f.length >= 3) push(f, 'wall')
    })
  }
  return cutRoof(fs, wing, owner)
}
// Axis-aligned bounds are a conservative broad phase. Sharing a face or
// touching at an edge keeps both solids in the same component. Only entire
// unchanged components with the same ordered sources may skip CSG.
export function combineShells(wings, build, work) {
  const input = wings.map(build)
  const parent = input.map((_, i) => i)
  function root(i) {
    while (parent[i] !== i) i = parent[i]
    return i
  }
  const bounds = input.map((fs) => {
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity]
    for (const f of fs)
      for (const p of f.p)
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], p[k])
          hi[k] = Math.max(hi[k], p[k])
        }
    return { lo, hi }
  })
  for (let i = 0; i < bounds.length; i++)
    for (let j = 0; j < i; j++) {
      const a = bounds[i],
        b = bounds[j]
      if (a.lo.every((v, k) => v <= b.hi[k] + epsilon && a.hi[k] >= b.lo[k] - epsilon))
        parent[root(i)] = root(j)
    }
  const groups = new Map()
  for (const [i, shell] of input.entries()) {
    const id = root(i)
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(shell)
  }
  const out = []
  for (const sources of groups.values()) {
    const old = work?.previous?.find(
      (g) => g.sources.length === sources.length && g.sources.every((s, i) => s === sources[i]),
    )
    const component = old ?? { sources, output: sources.reduce((a, b) => union(a, b), []) }
    if (work) {
      work.next.push(component)
      if (old) work.cache.componentReuses++
      else work.cache.componentBuilds++
    }
    for (const f of component.output) out.push(f)
  }
  return out
}
export function unionWings(b) {
  return combineShells(b.wings, (w) => shell(w, b))
}
export function paintOrder(fs, dir = [1, 1, 1]) {
  const out = [],
    stack = [partition(fs)]
  while (stack.length) {
    const node = stack.pop()
    if (!node) continue
    if (Array.isArray(node)) {
      for (const f of node) out.push(f)
      continue
    }
    const forward = dot(node.plane.normal, dir) >= 0
    stack.push(forward ? node.plus : node.minus, node.on, forward ? node.minus : node.plus)
  }
  return out
}
export function valleys(fs) {
  return roofNetwork(fs)
    .filter((r) => r.kind === 'valley')
    .map((r) => [r.a, r.b])
}

// Apply De Morgan's law to oriented BSP surfaces, retaining source tags.
function flip(fs) {
  return fs.map((f) => ({
    ...f,
    p: f.p.slice().reverse(),
    normal: f.normal.map((x) => -x),
    k: -f.k,
  }))
}
function combine(a, b, mode) {
  const out = mode === 'subtract' ? flip(union(flip(a), b)) : flip(union(flip(a), flip(b)))
  if (out.length && !inspectSolid(out).closed) throw Error('Non-manifold boolean result')
  return out
}
export function booleanSolid(a, b, mode) {
  if (!['subtract', 'intersect', 'union'].includes(mode)) throw Error('Unknown boolean operation')
  if (mode === 'union') return unionSolids([a, b])
  const prepared = (fs) => unionSolids([fs]).map((p) => face(p, 'solid'))
  return combine(prepared(a), prepared(b), mode).map((f) => f.p)
}
function cutRoof(fs, w, owner) {
  if (!w.roofCuts?.length) return fs
  const top = w.z + stack(w.model.floors)
  for (const hole of w.roofCuts) {
    const pt = ([x, y], z) => {
      const [u, v] = spin([x + w.x, y + w.y], owner.rotation)
      return [u + owner.x, v + owner.y, z]
    }
    const low = top - hole.depth,
      high = top + 10,
      p = ring(hole.polygon)
    const cutter = []
    const add = (points) => cutter.push({ ...face(points, 'reveal'), owner: w.id })
    for (const t of triangles(p)) {
      add(t.map((q) => pt(q, low)).reverse())
      add(t.map((q) => pt(q, high)))
    }
    for (const [a, b] of edges(p)) add([pt(a, low), pt(b, low), pt(b, high), pt(a, high)])
    fs = combine(fs, cutter, 'subtract')
  }
  return fs
}
