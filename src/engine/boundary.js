// Planar, oriented boundary representation. Split long edges at short neighbours
// before counting incidences or classifying seams. All distances are in metres.
import { edges, epsilon, triangles, turn, ring, area } from './polygon.js'
const tol = epsilon * 4
const sub = (a, b) => a.map((v, i) => v - b[i])
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0)
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a]
const len = (v) => Math.hypot(...v)
const point = (q) =>
  Array.isArray(q) &&
  q.length === 3 &&
  q.every((x) => Number.isFinite(x) && Math.abs(x) <= 10000000)
const major = (v) => v.reduce((k, x, i) => (Math.abs(x) > Math.abs(v[k]) ? i : k), 0)
function plane(p) {
  const origin = p[0]
  let n = [0, 0, 0]
  for (let i = 2; i < p.length; i++) {
    const c = cross(sub(p[i - 1], origin), sub(p[i], origin))
    n = n.map((x, j) => x + c[j])
  }
  const l = len(n)
  if (l < epsilon) throw Error('Degenerate face')
  const normal = n.map((x) => x / l)
  if (p.some((q) => Math.abs(dot(sub(q, origin), normal)) > tol)) throw Error('Non-planar face')
  return { normal, area: l / 2 }
}
// Project onto the most stable coordinate pair. Retain the original 3D
// vertices and winding, including for concave and vertical end caps.
export function planarPieces(p) {
  if (!Array.isArray(p) || p.length < 3 || !p.every(point)) throw Error('Invalid face')
  if (len(sub(p[0], p.at(-1))) < epsilon) p = p.slice(0, -1)
  const { normal } = plane(p),
    k = major(normal)
  const flat = p.map((q) => [q[(k + 1) % 3], q[(k + 2) % 3]])
  const poly = ring(flat)
  if (
    poly.every(
      (a, i) => turn(a, poly[(i + 1) % poly.length], poly[(i + 2) % poly.length]) >= -epsilon,
    )
  )
    return [p]
  const lookup = new Map(flat.map((q, i) => [q.join(','), p[i]]))
  return triangles(poly).map((t) =>
    (area(flat) > 0 ? t : t.reverse()).map((q) => lookup.get(q.join(','))),
  )
}
function vertexIndex() {
  const list = [],
    buckets = new Map()
  function add(q) {
    const [x, y, z] = q.map((v) => Math.floor(v / tol))
    for (let i = x - 1; i <= x + 1; i++)
      for (let j = y - 1; j <= y + 1; j++)
        for (let k = z - 1; k <= z + 1; k++) {
          const found = buckets.get(i + ',' + j + ',' + k)
          if (found) for (const id of found) if (len(sub(q, list[id])) <= tol) return id
        }
    const key = x + ',' + y + ',' + z
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(list.length)
    list.push(q)
    return list.length - 1
  }
  return { list, add }
}
function lower(a, k, x) {
  let l = 0,
    r = a.length
  while (l < r) {
    const i = (l + r) >>> 1
    if (a[i].p[k] < x) l = i + 1
    else r = i
  }
  return l
}
export function boundary(faces) {
  if (!faces.length) throw Error('Empty shell')
  const v = vertexIndex(),
    index = faces.map((f) => f.p.map(v.add))
  const axes = [0, 1, 2].map((k) =>
    v.list.map((p, id) => ({ p, id })).sort((a, b) => a.p[k] - b.p[k]),
  )
  const map = new Map(),
    vertices = v.list
  for (const [i, ids] of index.entries())
    for (const [a, b] of edges(ids)) {
      if (a === b) continue
      const p = vertices[a],
        q = vertices[b],
        d = sub(q, p),
        k = major(d)
      const sorted = axes[k],
        cuts = [a, b]
      const end = Math.max(p[k], q[k]) + tol
      for (
        let j = lower(sorted, k, Math.min(p[k], q[k]) - tol);
        j < sorted.length && sorted[j].p[k] <= end;
        j++
      ) {
        const { p: s, id } = sorted[j]
        if (id === a || id === b) continue
        const t = (s[k] - p[k]) / d[k]
        if (t > 0 && t < 1 && len(sub(s, p).map((w, m) => w - t * d[m])) < tol) cuts.push(id)
      }
      cuts.sort((u, w) => (vertices[u][k] - vertices[w][k]) / d[k])
      for (let j = 1; j < cuts.length; j++) {
        const x = cuts[j - 1],
          y = cuts[j],
          lo = Math.min(x, y),
          hi = Math.max(x, y),
          key = lo + ':' + hi
        if (!map.has(key)) map.set(key, { a: vertices[lo], b: vertices[hi], faces: [], balance: 0 })
        const e = map.get(key)
        e.faces.push(i)
        e.balance += x === lo ? 1 : -1
      }
    }
  return [...map.values()]
}
export function inspectSolid(input) {
  if (!Array.isArray(input) || !input.length) throw Error('Empty shell')
  const faces = input.map((f) => (Array.isArray(f) ? { p: f } : f))
  let volume = 0,
    surfaceArea = 0
  const origin = faces[0].p?.[0]
  for (const { p } of faces) {
    if (!Array.isArray(p) || !p.every(point) || p.length < 3) throw Error('Invalid face')
    surfaceArea += plane(p).area
    const a = sub(p[0], origin)
    for (let i = 2; i < p.length; i++)
      volume += dot(a, cross(sub(p[i - 1], origin), sub(p[i], origin))) / 6
  }
  const seams = boundary(faces)
  const openEdges = seams.filter((e) => e.faces.length === 1).length
  const nonManifoldEdges = seams.filter((e) => e.faces.length > 2).length
  const orientationErrors = seams.filter((e) => e.faces.length === 2 && e.balance).length
  return {
    closed: !(openEdges || nonManifoldEdges || orientationErrors),
    volume,
    surfaceArea,
    openEdges,
    nonManifoldEdges,
    orientationErrors,
    edges: seams.length,
  }
}
function seam(a, b, p, q) {
  const upper = (f) => f.tag === 'roof'
  const parallel = dot(a.normal, b.normal) > 1 - 1e-10
  if (parallel) return
  if (upper(a) && upper(b)) {
    // A point of the neighbouring facet above the supporting plane of this
    // facet denotes a concave fold. Ignore artificial coplanar cuts.
    let signed = 0
    for (const r of b.p) {
      const h = dot(a.normal, sub(r, p))
      if (Math.abs(h) > Math.abs(signed)) signed = h
    }
    if (Math.abs(signed) < epsilon) return
    if (signed > 0) return 'valley'
    return Math.abs(p[2] - q[2]) < tol ? 'ridge' : 'hip'
  }
  if (upper(a) || upper(b)) {
    const wall = upper(a) ? b : a
    if (wall.p.some((r) => r[2] > Math.max(p[2], q[2]) + tol)) return 'abutment'
    return Math.abs(p[2] - q[2]) < tol ? 'eave' : 'verge'
  }
  if (a.tag === 'wall' && b.tag === 'wall') return 'corner'
  if (a.tag === 'base' || b.tag === 'base') return 'base'
}
export function architecturalEdges(fs) {
  const out = []
  for (const { a, b, faces } of boundary(fs)) {
    if (faces.length !== 2) continue
    const kind = seam(fs[faces[0]], fs[faces[1]], a, b)
    if (kind) out.push({ kind, a, b, faces })
  }
  return out
}
export function roofNetwork(fs) {
  const parts = architecturalEdges(fs).filter((e) => e.kind !== 'corner' && e.kind !== 'base')
  const incident = new Map(),
    seen = new Set(),
    runs = []
  for (const e of parts)
    for (const p of [e.a, e.b]) {
      if (!incident.has(p)) incident.set(p, [])
      incident.get(p).push(e)
    }
  function extend(p, e) {
    while (incident.get(p).length === 2) {
      const n = incident.get(p).find((x) => x !== e)
      if (!n || seen.has(n) || n.kind !== e.kind) break
      const u = sub(e.a, e.b),
        v = sub(n.a, n.b)
      if (len(cross(u, v)) > tol * len(u) * len(v)) break
      seen.add(n)
      e = n
      p = n.a === p ? n.b : n.a
    }
    return p
  }
  for (const e of parts)
    if (!seen.has(e)) {
      seen.add(e)
      const a = extend(e.a, e),
        b = extend(e.b, e)
      runs.push({ kind: e.kind, a: [...a], b: [...b], length: len(sub(a, b)) })
    }
  return runs
}
