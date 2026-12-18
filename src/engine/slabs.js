import { profileGeometry, holesOf, roomOverlap } from './regions.js'
// Floor plates use a positive outer ring and a list of independent cuts.
// Keep disjoint convex cells for rendering, allocation, point tests and areas.
import {
  area,
  clip,
  contains,
  dist,
  edges,
  intersectionArea,
  rect2,
  ring,
  spin,
  triangles,
  turn,
} from './polygon.js'

const check = (ok, message) => {
  if (!ok) throw Error(message)
}
const measure = (cells) => cells.reduce((n, p) => n + Math.abs(area(p)), 0)
function difference(cell, mask) {
  // At each plane the rejected strip is outside the cut. Only the surviving
  // part is split by later planes, so no two returned strips overlap.
  const pieces = []
  let rest = cell
  for (const [a, b] of edges(mask)) {
    const scale = dist(a, b)
    const side = (q) => turn(a, b, q) / scale
    const remain = clip(rest, side)
    if (area(remain) < 1e-10) return [cell]
    const strip = clip(rest, (q) => -side(q))
    if (area(strip) > 1e-10) pieces.push(strip)
    rest = remain
  }
  return pieces
}
export function subtractCells(cells, cuts) {
  for (const p of cuts) {
    const convex = p.every((q, i) => turn(q, p[(i + 1) % p.length], p[(i + 2) % p.length]) >= 0)
    for (const mask of convex ? [p] : triangles(p)) {
      cells = cells.flatMap((c) => difference(c, mask))
      check(cells.length <= 4096, 'Floor subdivision budget exceeded')
    }
  }
  return cells
}
export function landing(core) {
  return Math.min(core.depth * 0.22, core.width * 0.4, 1.15)
}
export function corePlan(c, opening = false) {
  const h = opening && c.kind === 'stair' ? landing(c) : 0
  return rect2(c.x, c.y + h, c.width, c.depth - h)
}
function touches(a, b) {
  return (
    a.some((q) => contains(b, q) && !contains(b, q, false)) ||
    b.some((q) => contains(a, q) && !contains(a, q, false))
  )
}
export function prepareSlab(v, floor, source, outer, doc) {
  const index = floor.index,
    holes = source?.voids === undefined ? [] : source.voids
  check(Array.isArray(holes) && holes.length <= 32, 'Invalid slab openings')
  const cores = (v.a.cores ?? []).filter((c) => c.from <= index && c.to >= index)
  if (!holes.length && !cores.length) return
  const reservations = cores.map((c) => corePlan(c))
  const cuts = cores
    .filter((c) => index > c.from)
    .map((c) => ({ id: v.id + '/core/' + c.id, kind: c.kind, polygon: corePlan(c, true) }))
  const names = new Set()
  let vertices = 0
  for (const item of holes) {
    check(
      item &&
        typeof item.id === 'string' &&
        /^[A-Za-z][A-Za-z0-9_-]{0,62}$/.test(item.id) &&
        !names.has(item.id),
      'Invalid or duplicate opening ID',
    )
    names.add(item.id)
    const p = (item.polygon = item.profile
      ? profileGeometry(item.profile, item.tolerance).polygon
      : ring(item.polygon))
    vertices += p.length
    check(vertices <= 512, 'Opening vertex budget exceeded')
    check(
      p.every((q) => contains(outer, q, false)) &&
        !touches(p, outer) &&
        Math.abs(area(p) - intersectionArea(p, outer)) < 1e-7,
      'Opening outside or touching plate',
    )
    for (const r of reservations)
      check(
        !touches(p, r) && intersectionArea(p, r) < 1e-8,
        'Opening conflicts with core or opening',
      )
    for (const link of v.links.filter((l) => l.at === index)) {
      const level = doc.interiors[link.id].levels[link.j]
      for (const room of level.spaces) {
        const mapped = room.polygon.map((q) => {
          const [x, y] = spin(q, link.t.rotation)
          return [x + link.t.x, y + link.t.y]
        })
        const holes = holesOf(room).map((h) =>
          h.map((q) => {
            const [x, y] = spin(q, link.t.rotation)
            return [x + link.t.x, y + link.t.y]
          }),
        )
        check(
          roomOverlap({ polygon: p }, { polygon: mapped, holes }) < 1e-8,
          'Opening crosses apartment',
        )
      }
    }
    reservations.push(p)
    cuts.push({ id: floor.id + '/void/' + item.id, kind: 'void', polygon: p })
  }
  const gross = area(outer),
    cells = subtractCells(
      triangles(outer),
      cuts.map((o) => o.polygon),
    )
  const net = measure(cells),
    expected = gross - measure(cuts.map((o) => o.polygon))
  check(net > 1e-6 && Math.abs(net - expected) < 1e-6 + gross * 1e-10, 'Invalid slab area')
  floor.slab = { boundary: outer, gross, net, cuts, cells }
  if (cuts.length) floor.cells = cells
  if (!source) return
  // Exclude the full circulation footprint from generated rooms, including
  // the solid floor under the first flight and all access landings.
  const usable = subtractCells(triangles(outer), reservations)
  check(measure(usable) > 1e-6, 'No floor space outside openings and cores')
  return usable
}
export function describeSlab(e) {
  check(['floor', 'basement'].includes(e.kind), 'Expected a floor or basement')
  const boundary = e.slab?.boundary ?? e.cells?.[0] ?? rect2(0, 0, e.w, e.d)
  const s = e.slab ?? {
    gross: area(boundary),
    net: area(boundary),
    cuts: [],
    cells: triangles(boundary),
  }
  return structuredClone({
    id: e.id,
    index: e.index,
    elevation: e.z,
    height: e.h,
    outer: boundary,
    grossArea: s.gross,
    netArea: s.net,
    openings: s.cuts,
    cells: s.cells,
  })
}
