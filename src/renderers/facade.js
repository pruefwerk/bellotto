import { area, clip, edges, rect2, spin, turn } from '../engine/polygon.js'
import { plate } from '../engine/layout.js'

// Generate a single window grid in the source wall frame. Clip it against
// exposed fragments so that BSP splits and roof joints never restart a row.
export function facadePanels(b, w, f, emit) {
  if ((!w.facade && !w.facadeOpenings) || f.tag !== 'wall' || Math.abs(f.normal[2]) > 1e-7) return
  const [nx, ny] = f.normal
  const along = ([x, y]) => -ny * x + nx * y
  const depth = ([x, y]) => nx * x + ny * y
  const face = f.p.map((p) => [along(p), p[2]])
  const toWorld = ([x, y]) => {
    const [u, v] = spin([w.x + x, w.y + y], b.rotation)
    return [u + b.x, v + b.y]
  }
  const delta = 6e-6
  function detail(p, color, layer) {
    for (const [a, b] of edges(face)) {
      p = clip(p, (q) => turn(a, b, q))
      if (p.length < 3) return
    }
    if (area(p) < 1e-8) return
    emit(
      p.map(([t, z]) => [nx * f.k - ny * t, ny * f.k + nx * t, z]),
      color,
      layer,
    )
  }
  let z = w.z
  const high = Math.max(...face.map((p) => p[1])),
    low = Math.min(...face.map((p) => p[1]))
  for (const [i, floor] of w.model.floors.entries()) {
    const h = floor.height ?? 3,
      s = h / 3,
      base = z
    z += h
    if (z <= low + delta || base >= high - delta) continue
    for (const [edge, [a, b]] of edges(plate(w, floor).map(toWorld)).entries()) {
      if (Math.abs(depth(a) - f.k) > delta || Math.abs(depth(b) - f.k) > delta) continue
      const left = along(a),
        width = along(b) - left
      if (width < delta) continue
      const n = Math.min(80, Math.floor(width / 2.75))
      detail(rect2(left, base, width, (i ? 0.075 : 0.28) * s), '#94a9bb', 1)
      detail(rect2(left, base + h - 0.14 * s, width, 0.14 * s), '#f8fafc', 1)
      if (w.facadeOpenings) {
        for (const m of w.facadeOpenings.filter((o) => o.floor === floor.id && o.edge === edge)) {
          const x = left + m.offset,
            y = base + m.sill
          const c = m.color ?? (m.kind === 'window' ? '#9bc7da' : '#42657f')
          detail(rect2(x, y, m.width, m.height), '#40546a', 1)
          detail(rect2(x + 0.04, y + 0.04, m.width - 0.08, m.height - 0.08), c, 2)
          if (m.width > 0.6)
            detail(rect2(x + m.width / 2 - 0.022, y, 0.044, m.height), '#eef3f6', 3)
          if (m.kind === 'entrance')
            detail(rect2(x, y + m.height - 0.09, m.width, 0.09), '#d59156', 4)
        }
        continue
      }
      for (let j = 0; j < n; j++) {
        const x = left + (width * (j + 0.5)) / n
        const door = i === 0 && j === Math.floor(n / 2) && n >= 3 && ny > 0.72
        const sill = door ? 0.04 : 0.76
        const panel = (a, z, u, h, c, k) => detail(rect2(x + a, base + z * s, u, h * s), c, k)
        panel(-0.82, sill, 1.64, 2.44 - sill, '#59738c', 1)
        panel(-0.73, sill + 0.09, 1.46, 2.25 - sill, door ? '#628eae' : '#9ec3db', 2)
        detail(
          [
            [-0.7, sill + 0.12],
            [0.7, sill + 0.12],
            [0.7, 2.28],
          ].map(([u, v]) => [x + u, base + v * s]),
          '#c5dfec',
          3,
        )
        panel(-0.04, sill + 0.09, 0.08, 2.25 - sill, '#f1f7fa', 4)
        panel(-0.73, 1.91, 1.46, 0.065, '#f1f7fa', 4)
        panel(-0.92, door ? 2.45 : 0.66, 1.84, 0.12, door ? '#b47f57' : '#718da5', 2)
      }
    }
  }
}

// Dimensions are measured along the oriented boundary of the selected storey.
export function validateFacade(w) {
  const items = w.facadeOpenings
  if (items === undefined) return
  if (!Array.isArray(items) || items.length > 512) throw Error('Invalid facade opening list')
  const ids = new Set(),
    boxes = []
  for (const m of items) {
    const level = w.model.floors.find((f) => f.id === m.floor),
      segment = level && edges(plate(w, level))[m.edge]
    if (
      !segment ||
      !Number.isInteger(m.edge) ||
      typeof m.id !== 'string' ||
      !/^[A-Za-z][\w-]{0,62}$/.test(m.id) ||
      ids.has(m.id) ||
      !['entrance', 'window', 'door'].includes(m.kind) ||
      ![m.offset, m.sill, m.width, m.height].every(Number.isFinite) ||
      Math.min(m.sill, m.offset) < 0 ||
      Math.min(m.width, m.height) <= 0.1 ||
      m.sill + m.height > (level.height ?? 3) ||
      m.offset + m.width >
        Math.hypot(segment[1][0] - segment[0][0], segment[1][1] - segment[0][1]) + 1e-7 ||
      (m.color !== undefined && (typeof m.color !== 'string' || !/^#[a-fA-F0-9]{6}$/.test(m.color)))
    )
      throw Error('Invalid facade opening')
    if (
      boxes.some(
        (o) =>
          o.floor === m.floor &&
          o.edge === m.edge &&
          o.offset < m.offset + m.width &&
          m.offset < o.offset + o.width &&
          o.sill < m.sill + m.height &&
          m.sill < o.sill + o.height,
      )
    )
      throw Error('Overlapping facade openings')
    ids.add(m.id)
    boxes.push(m)
  }
}
