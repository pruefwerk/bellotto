import {
  contains,
  clip,
  edges,
  spin,
  turn,
  area,
  rect2,
  ring,
  intersectionArea,
} from '../engine/polygon.js'
import { plate, stack } from '../engine/layout.js'
// Rectangular footprints lie in the wing's horizontal frame. Clip to each
// exposed roof fragment, then lift each vertex back onto its owning plane.
export function mounts(w) {
  if (w.mounts !== undefined) {
    if (!Array.isArray(w.mounts) || w.mounts.length > 128) throw Error('Invalid mount list')
    const ids = new Set()
    return w.mounts.map((m) => {
      if (
        !/^[a-zA-Z][\w-]{0,62}$/.test(m.id) ||
        typeof m.id !== 'string' ||
        ids.has(m.id) ||
        !['solar', 'ventilation', 'heatPump', 'skylight', 'hatch', 'chimney', 'deck'].includes(
          m.kind,
        ) ||
        ![m.x, m.y, m.width, m.depth, m.rotation ?? 0].every(Number.isFinite) ||
        m.width <= 0 ||
        m.depth <= 0
      )
        throw Error('Invalid roof mount')
      ids.add(m.id)
      const p = ring(corners(m))
      if (Math.abs(area(p) - intersectionArea(p, plate(w, w.model.floors.at(-1)))) > 1e-6)
        throw Error('Roof mount outside plate')
      return m
    })
  }
  return w.model.equipment
    .filter((k) => k !== 'tanks')
    .map((kind) => {
      const [x, y, a, b] = {
        solar: [0.51, 0.71, 0.46, 0.24],
        heatPump: [0.23, 0.25, 0.11, 0.14],
        ventilation: [0.43, 0.25, 0.17, 0.13],
      }[kind]
      return {
        id: kind,
        kind,
        x: w.width * x,
        y: w.depth * y,
        width: w.width * a,
        depth: w.depth * b,
      }
    })
}
function corners(m, u = 0, v = 0, w = 1, d = 1) {
  return rect2((u - 0.5) * m.width, (v - 0.5) * m.depth, w * m.width, d * m.depth).map((p) => {
    const [x, y] = spin(p, m.rotation ?? 0)
    return [x + m.x, y + m.y]
  })
}
// All backends consume the same clipped panels on the exposed roof planes.
// The base layer provides the mount footprint for picking and annotations.
export function panels(b, wing, f, emit, items = mounts(wing)) {
  if (f.tag !== 'roof' || f.normal[2] < 1e-7) return
  const [x, y, z] = f.normal,
    buildingRotation = b.rotation,
    bx = b.x,
    by = b.y
  if (
    wing.model.floors.some((level) => level.plate) &&
    f.p.every((p) => p[2] < wing.z + stack(wing.model.floors) - 1e-7)
  )
    return
  for (const m of items) {
    let layer = 0
    function panel(u, v, w, d, fill) {
      const depth = Math.min(layer++, 2)
      let p = corners(m, u, v, w, d).map(([a, c]) => {
        const [dx, dy] = spin([a + wing.x, c + wing.y], b.rotation)
        return [dx + b.x, dy + b.y]
      })
      for (const [a, c] of edges(f.p)) p = clip(p, (q) => turn(a, c, q))
      if (Math.abs(area(p)) < 1e-8) return
      const base = p.map(([a, c]) => [a, c, (f.k - x * a - y * c) / z])
      const lifted = ([a, b, c]) => [a, b, c + (m.height ?? 0)]
      if (m.height && depth === 0)
        for (const [a, b] of edges(base)) {
          // Draw only housing perimeter segments, never internal tessellation seams.
          const border = corners(m).map(([a, b]) => {
            const [u, v] = spin([a + wing.x, b + wing.y], buildingRotation)
            return [u + bx, v + by]
          })
          if (
            edges(border).some(([s, t]) => Math.abs(turn(s, t, a)) + Math.abs(turn(s, t, b)) < 1e-6)
          )
            emit(m, [a, b, lifted(b), lifted(a)], '#53697d', -1)
        }
      emit(m, m.height ? base.map(lifted) : base, fill, depth)
    }
    panel(0, 0, 1, 1, '#243f56')
    panel(0.018, 0.04, 0.964, 0.92, '#c7dfed')
    if (m.kind === 'solar')
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 6; i++)
          panel(
            0.027 + i * 0.159,
            0.065 + j * 0.296,
            0.151,
            0.277,
            (i + j) % 2 ? '#23507a' : '#285b88',
          )
    else if (m.kind === 'deck')
      for (let j = 0; j < 12; j++) panel(0.02, 0.05 + j * 0.076, 0.96, 0.068, '#ba906a')
    else if (m.kind === 'skylight') panel(0.06, 0.08, 0.88, 0.84, '#72b0d7')
    else if (m.kind === 'hatch') panel(0.07, 0.08, 0.86, 0.84, '#8e9da6')
    else if (m.kind === 'chimney') panel(0.12, 0.12, 0.76, 0.76, '#38434c')
    else for (let j = 0; j < 6; j++) panel(0.09, 0.12 + j * 0.132, 0.82, 0.075, '#455f75')
  }
}

export function equipmentSVG(b, wing, f, project, scale = 1, pick, pen) {
  if (f.tag !== 'roof' || f.normal[2] < 1e-7) return ''
  let out = ''
  panels(b, wing, f, (m, p, fill, depth) => {
    const pts = p.map(project)
    const id = wing.mounts && b.id + '/' + wing.id + '/mount/' + m.id
    if (id && depth <= 0) pick?.(id, pts)
    if (pen)
      out += pen.face({
        points: pts,
        role: 'metal',
        source: fill,
        width: 0.4 * scale,
        attrs: ' data-mount="' + m.id + '"' + (id ? ' data-element="' + id + '"' : ''),
      })
    else
      out +=
        '<polygon data-mount="' +
        m.id +
        '" ' +
        (id ? 'data-element="' + id + '" ' : '') +
        'points="' +
        pts.join(' ') +
        '" fill="' +
        fill +
        '" stroke="' +
        fill +
        '" stroke-width="' +
        scale * 0.4 +
        '"/>'
  })
  return out
}

// Clearance is a rectangular keep-out margin in the installation's local axes.
export function roofLayout(w) {
  const outer = plate(w, w.model.floors.at(-1)),
    reservations = []
  const entries = w.mounts ? mounts(w) : []
  function reserve(p, id) {
    if (Math.abs(area(p) - intersectionArea(p, outer)) > 1e-6)
      throw Error('Roof clearance outside plate ' + id)
    for (const r of reservations)
      if (intersectionArea(p, r.p) > 1e-7) throw Error('Roof overlap ' + id + ' / ' + r.id)
    reservations.push({ p, id })
  }
  for (const m of w.mounts ?? []) {
    const c = m.clearance ?? 0,
      h = m.height ?? 0
    if (![c, h].every((n) => Number.isFinite(n) && n >= 0 && n <= 50))
      throw Error('Invalid mount height or clearance')
    reserve(corners({ ...m, width: m.width + 2 * c, depth: m.depth + 2 * c }), m.id)
  }
  const cuts = w.roofCuts ?? []
  if (!Array.isArray(cuts) || cuts.length > 16) throw Error('Invalid roof cuts')
  const ids = new Set()
  for (const cut of cuts) {
    if (
      typeof cut.id !== 'string' ||
      !/^[A-Za-z][\w-]{0,62}$/.test(cut.id) ||
      ids.has(cut.id) ||
      !Number.isFinite(cut.depth) ||
      cut.depth <= 0 ||
      cut.depth >= (w.model.floors.at(-1).height ?? 3)
    )
      throw Error('Invalid roof cut')
    ids.add(cut.id)
    cut.polygon = ring(cut.polygon)
    if (cut.polygon.length > 64 || cut.polygon.some((q) => !contains(outer, q, false)))
      throw Error('Invalid roof cut boundary')
    reserve(cut.polygon, cut.id)
  }
  return entries
}
