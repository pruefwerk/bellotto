import { isClosed } from './tourPaths.js'
import { fittings } from './tourFittings.js'
import { architecturalEdges } from '../engine/boundary.js'
import { coreParts } from '../engine/circulation.js'
import { compile, world } from '../engine/geometry.js'
import { localPoint, plate } from '../engine/layout.js'
import { area, bounds2, clip, dist, edges, rect2, triangles, turn } from '../engine/polygon.js'
import { regionCells } from '../engine/regions.js'
import { subtractCells } from '../engine/slabs.js'
import { unionWings } from '../engine/solid.js'
import { mounts, panels } from '../renderers/equipment.js'
import { wallSegments } from '../renderers/walls.js'

function aperture(kind, height) {
  const glazed = kind === 'window' || kind === 'skylight'
  return {
    glazed,
    sill: Math.min(height, glazed ? 0.86 : 0),
    head: Math.min(height, glazed || kind === 'balconyDoor' ? 2.16 : 2.08),
  }
}

// A segment is in room winding order and stops at both jambs. Keep openings
// addressable independently of the adjacent room that happens to own the wall.
function partition(draw, level, prefix, segment) {
  const { a, b, room, other, op } = segment
  const owner = prefix + (op?.id ?? room.id)
  const length = dist(a, b)
  const dx = (b[0] - a[0]) / length,
    dy = (b[1] - a[1]) / length
  const rotation = (Math.atan2(dy, dx) * 180) / Math.PI
  const pt = (s, z, k = 0) => [a[0] + s * dx - k * dy, a[1] + s * dy + k * dx, level.z + z]
  const balcony = room.kind === 'balcony'
  const t = other && other.kind !== 'balcony' ? 0.105 : 0.16
  const h = level.height
  function strip(role, start, end, bottom, top, width = t) {
    if (top <= bottom + 1e-6 || end <= start + 1e-6) return
    draw.box(
      owner,
      role,
      pt((start + end) / 2, (bottom + top) / 2),
      [end - start, width, top - bottom],
      rotation,
      0,
      balcony ? 'solid' : 'walls',
    )
  }
  function pane(lo, hi, sill, head) {
    if (hi > lo + 1e-6 && head > sill + 1e-6)
      draw.face(
        owner,
        'glass',
        [pt(lo, sill), pt(hi, sill), pt(hi, head), pt(lo, head)],
        balcony ? 'solid' : 'walls',
      )
  }
  // Edge of the structural slab, including the returns in floor openings.
  if (!other)
    draw.face(prefix + room.id, 'concrete', [
      pt(0, -0.15),
      pt(length, -0.15),
      pt(length, 0),
      pt(0, 0),
    ])
  if (balcony) {
    const enclosed =
      room.variant === 'enclosed' || (room.variant === 'loggia' && Math.abs(dx) < 0.001)
    const high = enclosed ? h : Math.min(h, 1.04)
    const role = room.rail === 'timber' ? 'wood' : 'metal'
    if (room.rail === 'glass' || enclosed) pane(0, length, 0.065, high)
    else if (['concrete', 'masonry'].includes(room.rail)) strip('stone', 0, length, 0, high, 0.09)
    const bars = !enclosed && (room.rail === 'metal' || room.rail === 'timber')
    const count = Math.min(120, Math.ceil(length / (bars ? 0.145 : 0.98)))
    strip(role, 0, length, 0.036, 0.065, 0.045)
    for (let i = 0; i <= count; i++) {
      const s = (length * i) / count
      const r = bars && i % 6 && i < count ? 0.009 : 0.019
      strip(role, s - r, s + r, 0, high, r * 2)
    }
    strip(role, 0, length, high, high + 0.045, 0.063)
    return
  }
  // Stop the mouldings at the jambs. Intermediate wall subdivisions share
  // a butt joint and only actual vertices need a return.
  function mouldings(start, end, skirting) {
    if (skirting) {
      strip('linen', start, end, 0.001, 0.093, t + 0.026)
      strip('stone', start, end, 0.093, 0.102, t + 0.019)
    }
    strip('linen', start, end, h - 0.058, h, t + 0.055)
    strip('ceramic', start, end, h - 0.081, h - 0.058, t + 0.028)
  }
  if (!op || op.kind === 'divider') {
    const extension = (p) => (room.polygon.some((q) => dist(p, q) < 1e-7) ? t / 2 : 0)
    const start = -extension(a),
      end = length + extension(b)
    strip('plaster', start, end, 0, h)
    mouldings(start, end, true)
    return
  }
  const { glazed, sill, head } = aperture(op.kind, h)
  const jamb = Math.min(0.025, length / 4)
  strip('plaster', 0, length, 0, sill)
  // The head frame owns the reveal. Starting the infill at the same
  // elevation would draw a second, coplanar soffit across the doorway.
  const frameTop = Math.min(h, head + 0.045)
  strip('plaster', 0, length, frameTop, h)
  if (h - head > 0.09) mouldings(0, length, glazed)
  if (head <= sill) return
  const frame = glazed ? 'metal' : 'oak'
  for (const s of [0, length - jamb]) strip(frame, s, s + jamb, sill, head, t + 0.018)
  strip(frame, 0, length, head, frameTop, t + 0.018)
  for (const s of [-0.047, length])
    strip('wood', s, s + 0.047, sill, Math.min(h, head + 0.045), t + 0.032)
  strip('wood', -0.047, length + 0.047, head + 0.045, Math.min(h, head + 0.075), t + 0.032)
  if (glazed) {
    strip('stone', -0.05, length + 0.05, sill - 0.022, sill + 0.025, t + 0.09)
    strip('metal', jamb, length - jamb, sill + 0.025, sill + 0.06, 0.06)
    pane(jamb, length - jamb, sill + 0.06, head)
    const bays = Math.min(12, Math.ceil(length / 1.3))
    for (let i = 1; i < bays; i++) {
      const t = (length * i) / bays
      strip(frame, t - 0.022, t + 0.022, sill + 0.06, head, 0.062)
    }
    if (head - sill > 1.1) strip(frame, jamb, length - jamb, head - 0.295, head - 0.265, 0.044)
  } else if (isClosed(op) || (op.kind === 'entrance' && !op.b)) {
    strip('wood', jamb, length - jamb, 0, head, 0.052)
    if (length > 0.4) {
      for (const z of [0.14, 1.1])
        strip('oak', 0.11, length - 0.11, z, Math.min(head - 0.1, z + 0.8), 0.065)
      strip('brass', length - 0.13, length - 0.09, 0.94, 1.08, 0.087)
      strip('metal', length - 0.235, length - 0.096, 1.003, 1.026, 0.148)
    }
  }
}

// Level-local XY and unit-local Z. A placed apartment changes frame once,
// outside the shell, so the same records serve both standalone and site tours.
export function unitShell(level, prefix, draw) {
  for (const room of level.spaces) {
    const owner = prefix + room.id
    const role = ['bathroom', 'accessibleBath', 'wc', 'shower'].includes(room.kind)
      ? 'ceramic'
      : room.kind === 'balcony'
        ? 'stone'
        : 'oak'
    for (const cell of regionCells(room)) {
      draw.face(
        owner,
        role,
        cell.map((p) => [...p, level.z]),
      )
      if (room.kind !== 'balcony') {
        // A second skin above the ceiling gives the shadow caster physical
        // thickness at grazing angles. Both surfaces respect the same holes.
        const top = level.z + level.height
        draw.face(owner, 'paint', cell.map((p) => [...p, top]).reverse(), 'ceiling')
        draw.face(
          owner,
          'concrete',
          cell.map((p) => [...p, top + 0.13]),
          'ceiling',
        )
      }
    }
  }
  for (const segment of wallSegments(level)) partition(draw, level, prefix, segment)
}

// Plan openings in the host plate frame, before the CSG splits an exposed
// facade into faces. Offset is measured from the beginning of a directed edge.
function floorRows(c, v, floor, presentation, report) {
  const { a: wing } = v
  const storey = c.get(v.id + '/floor/' + floor.id)
  const rows = edges(plate(wing, floor)).map(([a, b], edge) => {
    const length = dist(a, b),
      dx = (b[0] - a[0]) / length,
      dy = (b[1] - a[1]) / length
    return {
      edge,
      storey,
      a: world(storey, [...a, 0]),
      b: world(storey, [...b, 0]),
      length,
      local: ([x, y]) => [(x - a[0]) * dx + (y - a[1]) * dy, (y - a[1]) * dx - (x - a[0]) * dy],
      linked: [],
    }
  })
  for (const link of v.links.filter((l) => l.at === storey.index)) {
    const level = c.doc.interiors[link.id].levels[link.j]
    for (const op of level.openings) {
      if (op.b || op.kind === 'divider') continue
      const owner = link.id + '/unit/' + op.id
      const start = localPoint(link.t, op.start),
        end = localPoint(link.t, op.end)
      const row = rows.find(({ local, length }) => {
        const [u, h] = local(start),
          [t, k] = local(end)
        return (
          Math.abs(h - k) < 1e-5 &&
          Math.abs(h) <= 0.09 &&
          Math.min(u, t) >= -1e-6 &&
          Math.max(u, t) <= length + 1e-6
        )
      })
      if (!row) {
        if (op.kind === 'window')
          report(owner + ' is inset from the host facade. Kept in the unit only.')
        continue
      }
      const { sill, head } = aperture(op.kind, level.height)
      const offset = Math.min(row.local(start)[0], row.local(end)[0])
      row.linked.push({
        owner,
        kind: op.kind,
        closed: isClosed(op),
        offset,
        width: dist(start, end),
        sill,
        height: head - sill,
      })
    }
  }
  for (const row of rows) {
    const { edge, length, linked } = row
    if (wing.facadeOpenings !== undefined) {
      // An explicit exterior schedule, including an empty one, is authoritative
      // for this view. Unit navigation always retains the actual unit portals.
      row.openings = wing.facadeOpenings
        .filter((o) => o.floor === floor.id && o.edge === edge)
        .map((o) => ({ ...o, owner: storey.id }))
      for (const op of linked) {
        const match = row.openings.find(
          (o) =>
            op.kind === o.kind &&
            ['offset', 'width', 'sill', 'height'].every((k) => Math.abs(op[k] - o[k]) < 1e-4),
        )
        if (match) match.owner = op.owner
        else report(op.owner + ' conflicts with the explicit facade. Facade schedule used outside.')
      }
    } else if (linked.length || !(wing.facade || presentation)) row.openings = linked
    else {
      const n = Math.min(80, Math.floor(length / 2.75)),
        s = storey.h / 3
      row.openings = Array.from({ length: n }, (_, i) => ({
        owner: storey.id,
        kind: 'window',
        offset: (length * (i + 0.5)) / n - 0.82,
        width: 1.64,
        sill: 0.76 * s,
        height: 1.68 * s,
      }))
      if (n && !wing.facade) report(v.id + ' uses presentation windows on unspecified edges.')
    }
  }
  return rows
}

// A wall is a convex, exposed fragment. Project onto its own horizontal and
// vertical axes. Clip every detail there, so returns stop at an adjoining wing.
function facade(draw, face, owner, rows, presentation) {
  const [nx, ny] = face.normal
  const along = ([x, y]) => -ny * x + nx * y
  const depth = ([x, y]) => nx * x + ny * y - face.k
  const wall = face.p.map((p) => [along(p), p[2]])
  const [left, bottom, width, height] = bounds2(wall)
  const boundary = edges(wall)
  const point = ([t, z], d = 0) => [nx * (face.k + d) - ny * t, ny * (face.k + d) + nx * t, z]
  const cutouts = []
  function panel(id, role, x, z, w, h, front, back) {
    if (
      w < 1e-6 ||
      h < 1e-6 ||
      x > left + width ||
      x + w < left ||
      z > bottom + height ||
      z + h < bottom
    )
      return
    const box = rect2(x, z, w, h)
    let polygon = box
    for (const [a, b] of boundary) {
      polygon = clip(polygon, (q) => turn(a, b, q))
      if (polygon.length < 3) return
    }
    if (area(polygon) < 1e-8) return
    draw.face(
      id,
      role,
      polygon.map((p) => point(p, front)),
    )
    if (back === undefined) return
    for (const [a, b] of edges(polygon)) {
      if (edges(box).some(([p, q]) => Math.abs(turn(p, q, a)) + Math.abs(turn(p, q, b)) < 1e-7))
        draw.face(id, role, [point(a, back), point(b, back), point(b, front), point(a, front)])
    }
  }

  function opening(o, x, z) {
    const { width: w, height: h, owner: id } = o
    if (x > left + width || x + w < left || z > bottom + height || z + h < bottom || h <= 0) return
    cutouts.push(rect2(x, z, w, h))
    const frame = Math.min(0.06, w / 6, h / 6)
    const door =
      o.kind === 'entrance' ||
      o.kind === 'door' ||
      (isClosed(o) && !['window', 'skylight'].includes(o.kind))
    const trim = (role, u, v, a, b, front, back) => panel(id, role, x + u, z + v, a, b, front, back)
    // The jambs run back past the pane. No opaque panel behind the glazing.
    for (const u of [0, w - frame]) trim('metal', u, frame, frame, h - 2 * frame, 0.024, -0.139)
    for (const v of [0, h - frame]) trim('metal', 0, v, w, frame, 0.024, -0.139)
    if (door) {
      trim(o.color ?? 'wood', frame, frame, w - 2 * frame, h - 2 * frame, -0.045)
      if (w > 0.5 && h > 1.3) trim('brass', w - 0.18, 0.86, 0.03, 0.42, 0.027, -0.045)
    } else {
      trim(o.color ?? 'glass', frame, frame, w - 2 * frame, h - 2 * frame, -0.088)
      const count = Math.min(12, Math.ceil(w / 1.3))
      for (let j = 1; j < count; j++)
        trim('metal', (j * w) / count - 0.023, frame, 0.046, h - 2 * frame, -0.018, -0.118)
      if (h > 1.1) trim('metal', frame, h - 0.295, w - 2 * frame, 0.03, -0.035, -0.109)
    }
    if (o.sill >= 0.1) trim('stone', -0.09, -0.077, w + 0.18, 0.077, 0.185, 0)
    trim('wood', -0.083, h, w + 0.166, 0.095, 0.122, 0)
    for (const u of [-0.083, w]) trim('wood', u, 0, 0.083, h, 0.099, 0)
  }

  for (const row of rows) {
    const { a, b, length, storey, openings } = row
    const z = storey.z,
      h = storey.h,
      start = along(a)
    if (
      z + h < bottom + 1e-6 ||
      z > bottom + height - 1e-6 ||
      along(b) < start ||
      Math.abs(depth(a)) + Math.abs(depth(b)) > 1e-5
    )
      continue
    for (const o of openings) opening(o, start + o.offset, z + o.sill)

    // Horizontal courses are interrupted by any crossing doorway or transom.
    function course(role, base, span, offset) {
      let x = 0
      for (const o of openings
        .filter((o) => o.sill < base + span && o.sill + o.height > base)
        .sort((a, b) => a.offset - b.offset)) {
        panel(storey.id, role, start + x, z + base, o.offset - x, span, offset, 0)
        x = o.offset + o.width
      }
      panel(storey.id, role, start + x, z + base, length - x, span, offset, 0)
    }
    const base = storey.index ? 0.12 : 0.32
    course('stone', 0, base, 0.067)
    course('metal', base, 0.04, 0.079)
    course('wood', h - 0.22, 0.22, 0.103)
    if (!presentation) continue
    // Recesses between openings get individual projecting cedar boards.
    const count = Math.min(128, Math.ceil(length / 0.165))
    for (let i = 0; i < count; i++) {
      const w = length / count,
        x = i * w
      if (openings.some((o) => x + w > o.offset - 0.09 && x < o.offset + o.width + 0.09)) continue
      panel(
        storey.id,
        i % 5 === 1 ? '#a76a41' : '#b7784a',
        start + x,
        z + base + 0.04,
        w - 0.012,
        h - base - 0.26,
        0.047,
        0,
      )
    }
  }
  for (const piece of subtractCells([wall], cutouts))
    draw.face(
      owner,
      'plaster',
      piece.map((q) => point(q)),
    )
}

// Furnished rooms are visible through the host apertures. Only shared
// partitions are repeated here: the union already supplies the perimeter.
function linkedRooms(c, v, floor, draw) {
  for (const link of v.links.filter((l) => l.at === floor.index)) {
    const level = c.doc.interiors[link.id].levels[link.j],
      prefix = link.id + '/unit/'
    const place = (q) => world(floor, [...localPoint(link.t, q), 0])
    for (const segment of wallSegments(level)) {
      if (!segment.other && segment.room.kind !== 'balcony') continue
      const { room, a, b } = segment
      partition(draw, { z: floor.z, height: level.height }, prefix, {
        ...segment,
        room: { ...room, polygon: [] },
        a: place(a),
        b: place(b),
      })
    }
    for (const room of level.spaces) {
      for (const item of room.items) {
        const [x, y] = place([item.x, item.y])
        const rotation = item.rotation + link.t.rotation + floor.owner.rotation
        fittings({ ...item, x, y, rotation }, floor.z, prefix + item.id, draw, 'low')
      }
    }
  }
}

function circulation(draw, v, floor) {
  const { index, h } = floor
  for (const core of v.a.cores ?? []) {
    if (index < core.from || index > core.to) continue
    const owner = v.id + '/core/' + core.id
    coreParts(
      core,
      index,
      h,
      (p, z, height, color, part) => {
        const [x, y, w, d] = bounds2(p)
        const role = ['tread', 'rail'].includes(part)
          ? 'oak'
          : ['riser', 'landing', 'turn'].includes(part)
            ? 'concrete'
            : 'metal'
        draw.box(
          owner,
          role,
          world(floor, [x + w / 2, y + d / 2, z + height / 2]),
          [w, d, height],
          floor.owner.rotation,
        )
      },
      (points) =>
        draw.face(
          owner,
          'wood',
          points.map((p) => world(floor, p)),
        ),
    )
  }
}

function slabs(c, v, draw) {
  for (const source of v.model.floors) {
    const floor = c.get(v.id + '/floor/' + source.id)
    const cells = floor.slab?.cells ?? triangles(plate(v.a, source))
    for (const p of cells) {
      // The ground floor lies just above the union's exposed base.
      const level = floor.index === 0 ? 0.008 : 0
      draw.face(
        floor.id,
        'oak',
        p.map((q) => world(floor, [...q, level])),
      )
      if (floor.index === v.model.floors.length - 1)
        draw.face(
          floor.id,
          'plaster',
          p.map((q) => world(floor, [...q, floor.h - 0.09])).reverse(),
          'roof',
        )
    }
    circulation(draw, v, floor)
    linkedRooms(c, v, floor, draw)
  }
}

// Standing seams are clipped in-plane rather than drawn on the bounding
// rectangle. Horizontal world offsets continue uninterrupted across BSP cuts.
function roofing(draw, v, face, items) {
  const owner = v.id + '/roof'
  draw.face(owner, 'roof', face.p, 'roof')
  const [nx, ny, nz] = face.normal,
    rise = Math.hypot(nx, ny)
  if (rise > 1e-5 && nz > 1e-5) {
    const along = ([x, y]) => (ny * (x - v.owner.x) - nx * (y - v.owner.y)) / rise
    const t = face.p.map(along),
      start = Math.min(...t),
      end = Math.max(...t)
    const pitch = Math.max(0.54, Math.hypot(v.w, v.d) / 180)
    for (let i = Math.ceil(start / pitch); i * pitch < end; i++) {
      const p = clip(
        clip(face.p, (q) => along(q) - i * pitch),
        (q) => i * pitch + 0.039 - along(q),
      )
      if (area(p) < 1e-8) continue
      const up = ([x, y, z]) => [x, y, z + 0.032]
      draw.face(owner, '#697c7f', p.map(up), 'roof')
      for (const [a, b] of edges(p))
        if (Math.abs(along(a) - along(b)) < 1e-6)
          draw.face(owner, 'metal', [a, b, up(b), up(a)], 'roof')
    }
  }
  panels(
    v.owner,
    v.a,
    face,
    (item, p, color, layer) => {
      const address = v.id + (v.a.mounts ? '/mount/' : '/equipment/') + item.id
      draw.face(
        address,
        color,
        p.map(([x, y, z]) => [x, y, z + Math.max(0, layer) * 0.009]),
        'roof',
      )
    },
    items,
  )
}

function trimBuilding(draw, building, faces) {
  for (const { a, b, kind, faces: pair } of architecturalEdges(faces)) {
    if (kind === 'base') continue
    const adjacent = pair.map((i) => faces[i])
    const roof = adjacent.find((f) => f.tag === 'roof')
    const wall = adjacent.find((f) => f.tag === 'wall')
    const id = building.id + '/' + (roof ?? wall).owner
    const length = dist(a, b)
    if (kind === 'corner' && length < 1e-6) {
      const h = Math.abs(b[2] - a[2])
      if (h > 0.3)
        draw.box(id, 'wood', [a[0], a[1], (a[2] + b[2]) / 2], [0.174, 0.174, h], building.rotation)
      continue
    }
    if (!roof || length < 1e-6) continue
    const owner = id + '/roof'
    const dx = (b[0] - a[0]) / length,
      dy = (b[1] - a[1]) / length
    const rotation = (Math.atan2(dy, dx) * 180) / Math.PI
    if (kind === 'eave' && wall) {
      const [nx, ny] = wall.normal
      const course = (role, offset, w, z, h) =>
        draw.box(
          owner,
          role,
          [(a[0] + b[0]) / 2 + nx * offset, (a[1] + b[1]) / 2 + ny * offset, a[2] + z],
          [length + w, w, h],
          rotation,
          0,
          'roof',
        )
      course('oak', 0.15, 0.33, -0.133, 0.098)
      course('roof', 0.17, 0.37, -0.038, 0.092)
      course('metal', 0.362, 0.06, -0.067, 0.123)
    } else {
      const at = (p, offset, z) => [p[0] - dy * offset, p[1] + dx * offset, p[2] + z]
      for (const side of [-1, 1]) {
        const strip = [
          at(a, 0, 0.074),
          at(b, 0, 0.074),
          at(b, 0.102 * side, 0.012),
          at(a, 0.102 * side, 0.012),
        ]
        draw.face(owner, 'metal', side === 1 ? strip : strip.reverse(), 'roof')
      }
    }
  }
}

export function siteShell(siteDocument, draw, { presentation = false, diagnostics = [] } = {}) {
  const c = compile(siteDocument)
  const report = (msg) => {
    if (!diagnostics.includes(msg)) diagnostics.push(msg)
  }
  for (const building of c.doc.buildings) {
    const faces = unionWings(building)
    for (const wing of building.wings) {
      const v = c.get(building.id + '/' + wing.id)
      const rows = wing.model.floors.flatMap((f) => floorRows(c, v, f, presentation, report))
      const items = mounts(wing).map((o) => ({
        ...o,
        height: o.height ?? (o.kind === 'solar' ? 0.074 : 0.21),
      }))
      if (items.length && !wing.mounts)
        report(v.id + ' uses inferred positions for declared roof equipment.')
      for (const face of faces) {
        if (face.owner !== wing.id) continue
        if (face.tag === 'roof') roofing(draw, v, face, items)
        else if (face.tag === 'wall' && Math.abs(face.normal[2]) < 1e-7)
          facade(draw, face, v.id, rows, presentation)
        else draw.face(v.id, 'stone', face.p)
      }
      slabs(c, v, draw)
    }
    trimBuilding(draw, building, faces)
  }
}
