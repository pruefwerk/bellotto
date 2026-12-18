import { visibleFragments } from '../engine/visibility14.js'
import { regionCells, profilePath, holesOf } from '../engine/regions.js'
import { coreParts } from '../engine/circulation.js'
import { check } from '../engine/geometry.js'
import { localPoint, plate, shifted, outlines } from '../engine/layout.js'
import { rect2, edges, area, spin, bounds2, triangles, clip } from '../engine/polygon.js'
import { wallSegments, wallGeometry } from './walls.js'
import { prismSurfaces, fixturePrisms, tintSide, roomColor } from './surfaces.js'
import { escape } from '../engine/model.js'
import { painter } from './painter.js'

export function physicalView(c, o, v, collect) {
  const rotation = o.rotation ?? 0,
    section = o.view === 'section',
    plan = o.view === 'floor'
  const stack = section || ['exploded', 'site-exploded'].includes(o.view)
  const level = o.floor ?? v.model.floors[0].id
  const floors = v.model.floors.map((f) => ({
    ...c.get(v.id + '/floor/' + f.id),
    name: f.name,
    source: f,
  }))
  if (v.model.basement)
    for (let i = 0; i < (v.a.basements?.length ?? 1); i++) {
      const id = 'basement' + (i ? i + 1 : '')
      floors.unshift({ ...c.get(v.id + '/' + id), name: 'B' + (i + 1), source: { id, rooms: [] } })
    }
  const chosen = floors.find((f) => f.source.id === level)
  check(chosen, 'Unknown floor')
  const sliced = o.view === 'cutaway'
  const visible = stack ? floors : sliced ? floors.filter((f) => f.index <= chosen.index) : [chosen]
  const cut = o.cut,
    spread = o.spread ?? (stack && !section ? v.d * 0.74 + v.w * 0.34 : 0)
  check(
    Number.isFinite(rotation) &&
      Number.isFinite(spread) &&
      spread >= 0 &&
      spread <= 1000 &&
      (cut === undefined || Number.isFinite(cut)),
    'Invalid physical camera',
  )
  const S = plan ? 48 : 38
  const raw = ([a, b, z = 0]) => {
    const [x, y] = spin([a, b], rotation)
    return plan ? [x, y] : section ? [x, -z] : [(x - y) * Math.sqrt(0.75), (x + y) * 0.5 - z]
  }
  const project = (p) => raw(p).map((n) => Math.round(n * S * 1000) / 1000)
  const shift = (f) => f.z - v.z + spread * f.index
  const layers = [],
    points = [],
    labels = [],
    picks = []
  const pending = [],
    rayFaces = [],
    resolve = o.hiddenSurfaces && !plan && !collect
  let visibilityStats
  const depth = ([a, b, z]) => {
    const [x, y] = spin([a, b], rotation)
    return section ? y : x + y + z
  }
  const face = (id, p, color, stroke, opacity = 1, role) => {
    if (resolve) pending.push({ id, p, color, opacity, role })
    else emit(id, p, color, stroke, opacity, role)
  }
  const emit = (id, p, color, stroke, opacity, role) => {
    const pts = p.map(project)
    if (Math.abs(area(pts)) < 1e-5) return
    points.push(...pts)
    picks.push({ id, pts })
    if (resolve && opacity === 1) rayFaces.push({ pts, depths: p.map(depth) })
    layers.push({ id, pts, color, stroke, opacity, role })
  }
  for (const floor of visible) {
    const z = shift(floor),
      draw = painter(raw, rotation, section),
      tops = []
    const slice = (p) => (cut === undefined ? p : clip(p, (q) => cut - spin(q, rotation)[1]))
    const slab = (id, p, h, col, line = col) => {
      const poly = slice(p.map((q) => [...q, h]))
      if (poly.length < 3) return
      if (collect) {
        collect(
          id,
          poly.map((q) => q.slice(0, 2)),
          h - 0.014,
          0.014,
          col,
          1,
        )
        return
      }
      if (plan) face(id, poly, col, line)
      else draw.add(poly, { id, col, line })
    }
    function box(id, poly, base, h, color, alpha = 1, role) {
      poly = slice(poly)
      if (poly.length < 3 || h < 1e-6) return
      if (collect) {
        collect(
          id,
          poly.map((q) => q.slice(0, 2)),
          base,
          h,
          color,
          alpha,
        )
        return
      }
      if (plan) {
        tops.push({ id, poly, base, h, color, role })
        return
      }
      prismSurfaces(poly, base, h, (p, k) => {
        const top = k === 'top'
        if (top ? section : raw(p[0])[0] <= raw(p[1])[0] + 1e-8) return
        draw.add(p, {
          id,
          col: top ? color : tintSide(color, raw(p[0])[1] > raw(p[1])[1] ? 0.9 : 0.77),
          alpha,
          role,
        })
      })
    }
    const boundary = plate(v.a, floor.source)
    const links = v.links.filter((l) => l.at === floor.index)
    const color = floor.index < 0 ? '#dce4ec' : '#f1f3f5'
    for (const tri of floor.slab?.cells ?? triangles(boundary))
      slab(floor.id, tri, z - 0.016, color)
    // Expose the vertical faces of each aperture, including the stairwell
    // when its furniture is hidden. No white paint or opaque mask is used.
    if (!collect)
      for (const hole of floor.slab?.cuts ?? [])
        for (const [a, b] of edges(hole.polygon)) {
          const upper = [...a, z - 0.016],
            end = [...b, z - 0.016]
          if (plan) {
            const line = slice([upper, end])
            if (line.length >= 2) layers.push({ line: line.map(project) })
          } else if (raw(a)[0] < raw(b)[0] - 1e-8) {
            const p = slice([upper, end, [...b, z - 0.23], [...a, z - 0.23]])
            if (p.length >= 3) draw.add(p, { id: floor.id, col: '#8ea5b9', role: 'reveal' })
          }
        }
    for (const [a, b] of edges(boundary)) {
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        l = Math.hypot(dx, dy)
      const d = [(-dy / l) * 0.09, (dx / l) * 0.09]
      box(
        floor.id,
        [a, b, [b[0] + d[0], b[1] + d[1]], [a[0] + d[0], a[1] + d[1]]],
        z - 0.23,
        0.3,
        '#8299af',
      )
    }
    if (!links.length) {
      for (const room of floor.source.rooms) {
        const e = c.get(floor.id + '/room/' + room.id)
        const cells = e.cells ?? [rect2(0, 0, e.w, e.d)]
        for (const cell of cells)
          slab(e.id, shifted(cell, e.x - v.x, e.y - v.y), z, roomColor(room.kind))
        if (o.walls !== 'off')
          for (const outline of outlines(e))
            for (const [a, b] of edges(shifted(outline, e.x - v.x, e.y - v.y))) {
              if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.001) continue
              const room = { id: e.id, polygon: boundary }
              wallGeometry(
                { room, a, b },
                { height: floor.h },
                raw,
                { view: section ? 'section' : 'isometric', walls: o.walls ?? 'low' },
                (poly, h, d, col, alpha) => box(e.id, poly, z + h, d, col, alpha),
              )
            }
      }
    }
    for (const { id, j, t } of links) {
      const l = c.doc.interiors[id].levels[j],
        ref = (k) => id + '/unit/' + k
      const frame = (p) => localPoint(t, p)
      const spaces = l.spaces.map((r) => ({
        ...r,
        polygon: r.polygon.map(frame),
        holes: holesOf(r).map((p) => p.map(frame)),
      }))
      const openings = l.openings.map((r) => ({ ...r, start: frame(r.start), end: frame(r.end) }))
      for (const r of spaces) {
        const key = ref(r.id),
          col = roomColor(r.kind)
        if (plan && cut === undefined && (r.profile || r.holes.length)) {
          const source = l.spaces.find((s) => s.id === r.id)
          const outline = [source.profile ?? source.polygon, ...(source.holes ?? [])]
            .map((loop) => profilePath(loop, (q) => project([...frame(q), z]), S))
            .join('')
          const pts = r.polygon.map(project)
          points.push(...pts)
          picks.push({ id: key, pts, holes: r.holes.map((h) => h.map(project)) })
          layers.push({ id: key, path: outline, color: col })
        } else for (const tri of regionCells(r)) slab(key, tri, z, col)
        if (o.furnished !== false)
          for (const item of r.items ?? []) {
            fixturePrisms(item, (poly, h, d, c) => box(ref(item.id), poly.map(frame), z + h, d, c))
          }
      }
      if (o.walls !== 'off')
        for (const segment of wallSegments({ spaces, openings })) {
          wallGeometry(
            segment,
            l,
            raw,
            { view: section ? 'section' : 'isometric', walls: o.walls ?? 'auto' },
            (poly, h, d, col, alpha) =>
              box(ref(segment.op?.id ?? segment.room.id), poly, z + h, d, col, alpha),
          )
        }
    }
    if (o.cores !== false)
      for (const core of v.a.cores ?? []) {
        if (floor.index < core.from || floor.index > core.to) continue
        const id = v.id + '/core/' + core.id
        coreParts(
          core,
          floor.index,
          floor.h,
          (p, h, d, color, role) => box(id, p, z + h, d, color, 1, role),
          (p, col) => {
            if (collect) return
            const shape = slice(p.map(([x, y, h]) => [x, y, z + h]))
            if (shape.length < 3) return
            if (plan)
              tops.push({
                id,
                poly: shape.map((q) => q.slice(0, 2)),
                base: z,
                h: floor.h + 1,
                color: col,
                role: 'rail',
              })
            else draw.add(shape, { id, col, line: col, role: 'rail' })
          },
        )
      }
    if (collect) continue
    if (plan)
      for (const t of tops.sort((a, b) => a.base + a.h - b.base - b.h))
        face(
          t.id,
          t.poly.map((q) => [...q, t.base + t.h]),
          t.color,
          '#8499ab',
          1,
          t.role,
        )
    else
      for (const { p, tag } of draw.ordered())
        face(tag.id, p, tag.col, tag.line ?? '#8499ab', tag.alpha, tag.role)
    if (o.dimensions !== false) {
      const y = Math.min(...boundary.map((q) => project([...q, z + floor.h])[1]))
      labels.push({ y, text: floor.name + '   ·   ' + floor.h.toFixed(2) + ' m' })
    }
  }
  if (collect) return
  if (resolve) {
    const result = visibleFragments(pending, { rotation, view: section ? 'section' : 'isometric' })
    visibilityStats = Object.freeze(result.stats)
    for (const { id, p, color, opacity, role } of result.fragments)
      emit(id, p, color, color, opacity, role)
  }
  check(points.length, 'Cut misses building')
  const [x, y, width, height] = bounds2(points),
    tx = 52 - x,
    ty = 76 - y
  const move = ([u, t]) => [tx + u, ty + t]
  // The camera resolves clipping and face order once. Repainting an unchanged
  // camera never has to regenerate furniture, clip solids or sort the floors.
  function paint(pen) {
    const body = layers
      .map(({ id, pts, color, stroke, opacity, role, line, path }) => {
        if (line)
          return pen
            ? pen.line(line, 1.5)
            : '<polyline points="' +
                line.join(' ') +
                '" fill="none" stroke="#718a9f" stroke-width="1.5"/>'
        if (path)
          return pen
            ? pen.face({ path, role: 'floor', source: color, attrs: ' data-element="' + id + '"' })
            : '<path data-element="' +
                id +
                '" d="' +
                path +
                '" fill="' +
                color +
                '" fill-rule="evenodd"/>'
        if (pen) {
          const el = c.elements.get(id)
          const material =
            el?.kind === 'fixture'
              ? 'fixture'
              : opacity < 1
                ? 'glass'
                : stroke === color
                  ? 'floor'
                  : 'wall'
          return pen.face({
            points: pts,
            role: material,
            source: color,
            edge: stroke,
            attrs:
              (role ? ' data-part="' + role + '"' : '') +
              ' data-element="' +
              id +
              '" opacity="' +
              opacity +
              '"',
          })
        }
        return (
          '<polygon ' +
          (role ? 'data-part="' + role + '" ' : '') +
          'data-element="' +
          id +
          '" points="' +
          pts.join(' ') +
          '" fill="' +
          color +
          '" stroke="' +
          stroke +
          '" stroke-linejoin="round" stroke-width=".75" opacity="' +
          opacity +
          '"/>'
        )
      })
      .join('')
    let svg = '<g transform="translate(' + tx + ' ' + ty + ')">' + body + '</g>'
    if (labels.length)
      svg += labels
        .map(
          (l) =>
            '<text x="30" y="' +
            Math.max(25, l.y + ty - 14) +
            '" font-size="15" font-weight="600" fill="' +
            (pen?.ink ?? '#37526d') +
            '">' +
            escape(l.text) +
            '</text>',
        )
        .join('')
    return svg
  }
  const world = (e, q) => {
    if (e !== v && e.v !== v) return null
    let i = e.floor?.index ?? e.index
    if (e.kind === 'core') {
      const at = floors.findLast((f) => f.z <= e.z + q[2] + 1e-7 && f.index <= e.core.to)
      i = at?.index
    }
    if (i !== undefined && !stack && (sliced ? i > chosen.index : i !== chosen.index)) return null
    if (
      sliced &&
      ['roof', 'mount', 'equipment'].includes(e.kind) &&
      e.z >= chosen.z + chosen.h - 1e-7
    )
      return null
    const p = [e.x - v.x + q[0], e.y - v.y + q[1], e.z - v.z + q[2] + spread * (i ?? 0)]
    if (cut !== undefined && spin(p, rotation)[1] > cut + 1e-7) return null
    return p
  }
  const point = (e, q) => {
    const p = world(e, q)
    return p && move(project(p))
  }
  const depthOf = (ref) => depth(world(ref.e, ref.q))
  const polygons = (e) =>
    outlines(e).map((loop) => {
      const clipped =
        cut === undefined
          ? loop
          : clip(loop, (q) => cut - spin([e.x - v.x + q[0], e.y - v.y + q[1]], rotation)[1])
      return clipped.map((q) => point(e, [...q, 0])).filter(Boolean)
    })
  const polygon = (e) => polygons(e)[0] ?? []
  const xy = (q) => {
    check(Array.isArray(q) && q.length === 2 && q.every(Number.isFinite), 'Expected XY')
    return q
  }
  const floorFrame = plan
    ? Object.freeze({
        id: chosen.id,
        toFloor: (q) =>
          spin(
            xy(q).map((a, i) => (a - (i ? ty : tx)) / S),
            -rotation,
          ),
        toDrawing: (q) => move(spin(xy(q), rotation).map((a) => a * S)),
      })
    : undefined
  return {
    paint,
    point,
    polygon,
    polygons,
    visibilityStats,
    faces: resolve ? rayFaces : undefined,
    depthOf,
    floorFrame,
    tx,
    ty,
    picks,
    w: Math.ceil(width + 104),
    h: Math.ceil(height + 124),
  }
}
