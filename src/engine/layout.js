import { normalizeRegion, roomOverlap, holesOf, regionCells } from './regions.js'
// Floor plates and linked units use metres in wing space. Cells are a
// disjoint partition, so clipping can produce multiple disconnected pieces.
import {
  edges,
  dist,
  shared,
  area,
  clip,
  triangles,
  contains,
  bounds2,
  spin,
  rect2,
  ring,
  intersectionArea,
} from './polygon.js'
export function stack(floors) {
  return floors.reduce((n, f) => n + (f.height ?? 3), 0)
}
export function plate(w, f) {
  return f?.plate ?? w.footprint ?? rect2(0, 0, w.width, w.depth)
}
export function shifted(p, x, y) {
  return p.map(([a, b]) => [a + x, b + y])
}
export function localPoint(t, q) {
  const [dx, dy] = spin(q, t.rotation)
  return [t.x + dx, t.y + dy]
}
const requireValue = (ok, msg) => {
  if (!ok) throw Error(msg)
}
export function arrange(w, key, doc) {
  const floors = w.model.floors,
    record = [],
    occupied = floors.map(() => []),
    heights = floors.map(() => 0)
  const base = plate(w)
  for (const f of floors) {
    if (f.plate) {
      f.plate = ring(f.plate)
      requireValue(
        Math.abs(intersectionArea(f.plate, base) - area(f.plate)) < 1e-6,
        'Plate outside wing',
      )
    }
    if (
      f.heightSource === 'interior' &&
      Object.keys(doc.interiors ?? {}).some((k) => k.startsWith(key + '/floor/'))
    ) {
      delete f.height
      delete f.heightSource
    }
    if (f.height !== undefined)
      requireValue(
        Number.isFinite(f.height) && f.height >= 1 && f.height <= 50,
        'Invalid storey height',
      )
  }
  for (const [id, d] of Object.entries(doc.interiors ?? {})) {
    if (!id.startsWith(key + '/floor/')) continue
    const i = floors.findIndex((f) =>
      f.rooms.some(
        (r) =>
          r.apartment !== undefined && key + '/floor/' + f.id + '/apartment/' + r.apartment === id,
      ),
    )
    requireValue(
      i >= 0 && d.levels?.length && i + d.levels.length <= floors.length,
      'Invalid apartment host ' + id,
    )
    for (const l of d.levels) for (const r of l.spaces) if (r.profile || r.holes) normalizeRegion(r)
    const [x, y, a, b] = bounds2(d.levels.flatMap((l) => l.spaces.flatMap((s) => s.polygon)))
    const t = {
      rotation: 0,
      ...(doc.placements?.[id] ?? { x: (w.width - a) / 2 - x, y: (w.depth - b) / 2 - y }),
    }
    requireValue([t.x, t.y, t.rotation].every(Number.isFinite), 'Invalid apartment transform')
    for (const [j, l] of d.levels.entries()) {
      const at = i + j,
        p = plate(w, floors[at])
      requireValue(
        Number.isFinite(l.height) && l.height >= 1 && l.height <= 50,
        'Invalid apartment height',
      )
      heights[at] = Math.max(heights[at], l.height)
      const polygons = l.spaces.map((r) => {
        const poly = ring(r.polygon.map((q) => localPoint(t, q)))
        requireValue(
          Math.abs(intersectionArea(poly, p) - area(poly)) < 1e-6,
          'Apartment outside floor plate ' + id + ' / ' + r.id,
        )
        const mapped = {
          polygon: poly,
          holes: holesOf(r).map((p) => p.map((q) => localPoint(t, q))),
        }
        for (const other of occupied[at])
          requireValue(roomOverlap(other, mapped) < 1e-6, 'Overlapping apartments ' + id)
        return mapped
      })
      occupied[at].push(...polygons)
      record.push({ id, t, at, j })
    }
  }
  for (const [i, h] of heights.entries())
    if (h) {
      const f = floors[i]
      if (f.height === undefined) {
        f.height = h
        f.heightSource = 'interior'
      } else requireValue(f.height >= h - 1e-7, 'Apartment exceeds fixed storey height')
    }
  for (const { id, j, at } of record) {
    const levels = doc.interiors[id].levels
    levels[j].z = stack(floors.slice(at - j, at))
  }
  return record
}
const measure = (cells) => cells.reduce((v, p) => v + Math.abs(area(p)), 0)
function portion(cells, k, a, b) {
  return cells
    .map((p) =>
      clip(
        clip(p, (q) => q[k] - a),
        (q) => b - q[k],
      ),
    )
    .filter((p) => Math.abs(area(p)) > 1e-9)
}
function partition(cells, k, ratios) {
  const [x, y, w, d] = bounds2(cells.flat()),
    lo = k ? y : x,
    hi = lo + (k ? d : w)
  const total = measure(cells),
    out = []
  let prev = lo,
    sum = 0
  for (const [i, f] of ratios.entries()) {
    sum += f
    let a = prev,
      b = hi
    if (i < ratios.length - 1)
      for (let j = 0; j < 39; j++) {
        const m = (a + b) / 2
        if (measure(portion(cells, k, lo, m)) < total * sum) a = m
        else b = m
      }
    const p = portion(cells, k, prev, b)
    requireValue(p.length, 'Empty floor allocation')
    out.push(p)
    prev = b
  }
  return out
}
export function divide(p, n, available) {
  const [rooms, stairs] = partition(available ?? triangles(p), 0, [0.86, 0.14])
  const cols = Math.ceil(n / 2),
    parts = []
  for (const [i, row] of partition(rooms, 1, n === 1 ? [1] : [0.5, 0.5]).entries()) {
    const m = i ? n - cols : cols
    parts.push(...partition(row, 0, Array(m).fill(1 / m)))
  }
  return { rooms: parts, stairs }
}
export function restrict(e, cells, v) {
  if (!cells) return
  const [x, y, w, d] = bounds2(cells.flat())
  Object.assign(e, { x: v.x + x, y: v.y + y, w, d, cells: cells.map((p) => shifted(p, -x, -y)) })
}
export function cellAnchor(e, q, mode) {
  const h = e.host ?? e
  if (!h.cells) return q
  const local = [q[0] + e.x - h.x, q[1] + e.y - h.y]
  if (h.cells.some((p) => contains(p, local))) return q
  requireValue(mode === 'semantic', 'Anchor outside occupied space')
  const cell = [...h.cells].sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0]
  const point = [0, 1].map((k) => cell.reduce((n, p) => n + p[k], 0) / cell.length)
  return [point[0] + h.x - e.x, point[1] + h.y - e.y, q[2]]
}
export function registerInteriors(doc, add, v, floor) {
  for (const link of v.links.filter((x) => x.at === floor.index)) {
    const { id, t, j } = link,
      unit = doc.interiors[id],
      level = unit.levels[j]
    const at = (q) => localPoint(t, q),
      path = (k) => id + '/unit/' + k
    function place(id, kind, parent, points, z, h, data) {
      const [x, y, w, d] = bounds2(points)
      return add(path(id), kind, parent, v.owner, v.x + x, v.y + y, floor.z + z, w, d, h, {
        v,
        floor,
        link,
        unit,
        localId: id,
        data,
        cells: points.length >= 3 ? [shifted(points, -x, -y)] : undefined,
      })
    }
    place(
      level.id,
      'unitLevel',
      id,
      rect2(...bounds2(level.spaces.flatMap((s) => s.polygon.map(at)))),
      0,
      level.height,
      level,
    )
    for (const s of level.spaces) {
      const host = place(s.id, 'space', path(level.id), s.polygon.map(at), 0, level.height, s)
      if (s.holes?.length) {
        const local = (p) => shifted(p.map(at), v.x - host.x, v.y - host.y)
        host.rings = [s.polygon, ...holesOf(s)].map(local)
        host.cells = regionCells(s).map(local)
      }
      for (const i of s.items ?? []) {
        const outline = rect2(-i.width / 2, -i.depth / 2, i.width, i.depth).map((q) => {
          const [a, b] = spin(q, i.rotation)
          return at([a + i.x, b + i.y])
        })
        place(i.id, 'fixture', path(s.id), outline, i.z, i.height, i)
      }
    }
    for (const op of level.openings)
      place(op.id, 'opening', path(op.a), [at(op.start), at(op.end)], 0, level.height, op)
  }
}
export function circulation(v, doc, add) {
  const { cores = [], basements = v.model.basement ? [3] : [] } = v.a
  requireValue(Array.isArray(cores) && cores.length <= 64, 'Invalid cores')
  const rects = []
  for (const core of cores) {
    const { x, y, width, depth, from, to, id, kind } = core
    requireValue(
      typeof id === 'string' &&
        /^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(id) &&
        ['stair', 'lift', 'shaft'].includes(kind) &&
        [x, y, width, depth].every(Number.isFinite) &&
        width > 0 &&
        depth > 0 &&
        Number.isInteger(from) &&
        Number.isInteger(to) &&
        from >= -basements.length &&
        from < to &&
        to < v.model.floors.length,
      'Invalid vertical connection',
    )
    requireValue(
      core.flight === undefined ||
        (kind === 'stair' && ['return', 'straight'].includes(core.flight)),
      'Invalid stair flight',
    )
    const p = rect2(x, y, width, depth)
    for (const prev of rects)
      if (from <= prev.to && prev.from <= to)
        requireValue(intersectionArea(p, prev.p) < 1e-6, 'Vertical connection overlap')
    rects.push({ p, from, to })
    for (let i = from; i <= to; i++) {
      const floor = v.model.floors[i]
      requireValue(
        Math.abs(intersectionArea(p, plate(v.a, floor)) - width * depth) < 1e-6,
        'Vertical connection outside plate',
      )
      for (const link of v.links.filter((l) => l.at === i))
        for (const room of doc.interiors[link.id].levels[link.j].spaces)
          requireValue(
            roomOverlap(
              { polygon: p },
              {
                polygon: room.polygon.map((q) => localPoint(link.t, q)),
                holes: holesOf(room).map((h) => h.map((q) => localPoint(link.t, q))),
              },
            ) < 1e-6,
            'Vertical connection crosses apartment',
          )
    }
    const low =
      from < 0
        ? -basements.slice(0, -from).reduce((a, b) => a + b, 0)
        : stack(v.model.floors.slice(0, from))
    const high =
      to < 0
        ? -basements.slice(0, -to - 1).reduce((a, b) => a + b, 0)
        : stack(v.model.floors.slice(0, to + 1))
    add(
      v.id + '/core/' + id,
      'core',
      v.id,
      v.owner,
      v.x + x,
      v.y + y,
      v.z + low,
      width,
      depth,
      high - low,
      { v, core },
    )
  }
}

// Cancel subdivision seams so a triangulation diagonal cannot be reported as a wall.
const boundaryCache = new WeakMap()
export function outlines(e) {
  if (e.rings) return e.rings
  if (boundaryCache.has(e)) return boundaryCache.get(e)
  const rings = e.cells ?? [
    e.kind === 'roof'
      ? plate(e.v.a, e.v.model.floors.at(-1))
      : (e.a?.footprint ?? rect2(0, 0, e.w, e.d)),
  ]
  if (rings.length === 1) return rings
  const all = rings.flatMap((p) => edges(p))
  const outline = []
  for (const [a, b] of all) {
    const len = dist(a, b)
    if (len < 1e-8) continue
    const parts = []
    for (const [c, d] of all) {
      if (a === c) continue
      const overlap = shared(a, b, c, d)
      if (overlap) parts.push(overlap.map((p) => dist(a, p) / len).sort((x, y) => x - y))
    }
    const at = (t) => a.map((v, i) => v + (b[i] - v) * t)
    let t = 0
    for (const [lo, hi] of parts.sort((p, q) => p[0] - q[0])) {
      if (lo > t + 1e-8) outline.push([at(t), at(lo)])
      t = Math.max(t, hi)
    }
    if (t < 1 - 1e-8) outline.push([at(t), b])
  }
  const loops = []
  while (outline.length) {
    const [a, b] = outline.pop()
    const loop = [a, b]
    while (dist(loop.at(-1), loop[0]) > 1e-6) {
      const i = outline.findIndex(([p]) => dist(p, loop.at(-1)) < 1e-6)
      if (i < 0) return rings
      loop.push(outline.splice(i, 1)[0][1])
    }
    loop.pop()
    if (loop.length >= 3) loops.push(loop)
  }
  if (!loops.length) return rings
  loops.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))
  boundaryCache.set(e, loops)
  return loops
}
