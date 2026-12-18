import { turn, area, bounds2, spin } from '../engine/polygon.js'
import { face, paintOrder } from '../engine/solid.js'

// A screen-space overlap only constrains order where both surfaces actually exist.
// Compare interpolated depth over the clipped polygon. Split intersecting faces
// and unresolved cycles with the same BSP used by structural projections.
function depth(d, q) {
  const { a, b, c, den, z } = d
  return z[0] + ((z[1] - z[0]) * turn(a, q, c) + (z[2] - z[0]) * turn(a, b, q)) / den
}
export function painter(raw, rotation, section, prior, work) {
  const queue = [],
    batches = new Map(),
    edges = [],
    cycles = new Map()
  const stats = work ?? {
    builtFaces: 0,
    reusedFaces: 0,
    depthTests: 0,
    reusedEdges: 0,
    splitGroups: 0,
    reusedGroups: 0,
  }
  let current,
    overflow = false
  function append(data, reused) {
    queue.push({ data, reused, after: [], n: 0 })
    if (reused) stats.reusedFaces++
    else stats.builtFaces++
  }
  // Batch identity comes from a validated fixture or wall record. Cached
  // coordinates contain no mutable visit flags or references to a scene.
  function batch(record, emit) {
    const retained = prior?.batches.get(record)
    if (retained) {
      batches.set(record, retained)
      for (const data of retained) append(data, true)
      return
    }
    current = []
    batches.set(record, current)
    emit()
    current = undefined
  }
  const dir = [...spin(section ? [0, 1] : [1, 1], -rotation), section ? 0 : 1]
  function add(p, tag) {
    const f = face(p, { ...tag, original: p })
    if (!f) return
    const pts = p.map(raw),
      signed = area(pts)
    if (Math.abs(signed) < 1e-8) return
    const [x, y, w, h] = bounds2(pts)
    const z = p.map((q) => dir.reduce((v, n, i) => v + n * q[i], 0))
    const [a, b, c] = pts,
      den = turn(a, b, c)
    if (Math.abs(den) < 1e-10) return
    const data = {
      f,
      pts: signed > 0 ? pts : pts.reverse(),
      x,
      y,
      r: x + w,
      b: y + h,
      plane: { a, b, c, den, z },
    }
    current?.push(data)
    append(data, false)
  }
  function ordered() {
    queue.sort((a, b) => a.data.x - b.data.x)
    const byData = new Map()
    const changed = []
    for (const [i, row] of queue.entries()) {
      row.order = i
      if (row.reused) byData.set(row.data, row)
      else changed.push(row)
    }
    function link(u, v) {
      u.after.push(v)
      v.n++
      if (edges.length < 32768) edges.push([u.data, v.data])
      else overflow = true
    }
    // Retained pairs have identical clipped geometry and depth under this
    // camera. Only links whose *two* endpoints survive are transferable.
    for (const [a, b] of prior?.edges ?? []) {
      const u = byData.get(a),
        v = byData.get(b)
      if (u && v) {
        link(u, v)
        stats.reusedEdges++
      }
    }
    const out = []
    let start = 0
    for (let i = 0; i < queue.length; i++) {
      const source = queue[i],
        a = source.data
      while (start < changed.length && changed[start].order <= i) start++
      const targets = source.reused ? changed : queue
      for (let j = source.reused ? start : i + 1; j < targets.length; j++) {
        const target = targets[j],
          b = target.data
        if (b.x >= a.r - 1e-7) break
        if (a.y >= b.b || b.y >= a.b) continue
        stats.depthTests++
        let p = a.pts
        for (let k = 0; k < b.pts.length; k++) {
          const u = b.pts[k],
            v = b.pts[(k + 1) % b.pts.length],
            result = []
          let prev = p[p.length - 1],
            s = turn(u, v, prev)
          for (const point of p) {
            const t = turn(u, v, point)
            if (s < 0 !== t < 0) {
              const fraction = s / (s - t)
              result.push([
                prev[0] + (point[0] - prev[0]) * fraction,
                prev[1] + (point[1] - prev[1]) * fraction,
              ])
            }
            if (t >= 0) result.push(point)
            prev = point
            s = t
          }
          p = result
          if (p.length < 3) break
        }
        if (p.length < 3 || Math.abs(area(p)) < 1e-7) continue
        const dz = p.map((q) => depth(a.plane, q) - depth(b.plane, q))
        if (Math.min(...dz) < -1e-6) link(source, target)
        if (Math.max(...dz) > 1e-6) link(target, source)
      }
    }
    // Restore cold sweep ordering before the global topological pass.
    // Edges involving changed geometry can create or break an entire cycle.
    if (prior) for (const row of queue) row.after.sort((a, b) => a.order - b.order)
    const ready = queue.filter((q) => !q.n)
    for (const a of ready) {
      out.push(a.data.f)
      for (const b of a.after) if (!--b.n) ready.push(b)
    }
    const remaining = queue.filter((q) => q.n).map((q) => q.data.f)
    if (remaining.length) {
      // Tarjan components isolate local intersections from all surfaces in front.
      const stack = [],
        groups = []
      let index = 0
      function visit(v) {
        v.low = v.index = index++
        v.open = true
        stack.push(v)
        for (const w of v.after) {
          if (w.index === undefined) {
            visit(w)
            v.low = Math.min(v.low, w.low)
          } else if (w.open) v.low = Math.min(v.low, w.index)
        }
        if (v.low === v.index) {
          const group = []
          let q
          do {
            q = stack.pop()
            q.open = false
            group.push(q.data.f)
          } while (q !== v)
          groups.push(group)
        }
      }
      for (const q of queue) if (q.n && q.index === undefined) visit(q)
      for (const g of groups.reverse()) {
        if (g.length === 1) {
          out.push(g[0])
          continue
        }
        const last = prior?.cycles.get(g[0])
        // BSP planes depend on the exact face sequence, including traversal
        // order. A merge, split or replacement must recompute the group.
        const same =
          last && last.input.length === g.length && g.every((f, i) => last.input[i] === f)
        const entry = same ? last : { input: g, output: paintOrder(g, dir) }
        if (same) stats.reusedGroups++
        else stats.splitGroups++
        cycles.set(g[0], entry)
        for (const face of entry.output) out.push(face)
      }
    }
    return out
  }
  return {
    add,
    ordered,
    batch,
    snapshot: () => (overflow || queue.length > 3500 ? undefined : { batches, edges, cycles }),
  }
}
