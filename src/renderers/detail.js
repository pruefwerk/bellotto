import { check } from '../engine/geometry.js'
import { illustrate } from './illustration.js'
export function detail(c, o) {
  const v = c.get(o.wing ?? c.volumes[0].id)
  check(v.kind === 'wing', 'Expected wing')
  const model = structuredClone(v.a.model)
  model.roof = ['pitched', 'gabled', 'flat', 'terrace'].includes(v.a.roof) ? v.a.roof : 'flat'
  model.profile = v.a.roof
  model.inclination = v.a.pitch
  const floors = model.floors,
    level = floors.findIndex((f) => f.id === (o.floor ?? floors[0].id))
  check(level >= 0, 'Unknown floor')
  const view = o.view === 'cutaway' ? 'exploded' : o.view
  const unit = view === 'floor' || view === 'apartment'
  const f = floors[level],
    selected = o.rooms ?? f.rooms.map((r) => r.id)
  const subset = f.rooms.filter((r) => selected.includes(r.id))
  if (unit) check(subset.length && subset.length === selected.length, 'Invalid room selection')
  let w = 780,
    h = 490,
    svg = ''
  const dims = (count, j) => {
    const cols = Math.ceil(count / 2),
      row = Math.floor(j / cols)
    const width = 450 / Math.min(cols, count - row * cols),
      depth = 264 / Math.ceil(count / cols)
    return [(j % cols) * width, row * depth, width, depth]
  }
  if (view === 'floor') {
    subset.forEach((r, j) => {
      const [x, y, a, b] = dims(subset.length, j)
      svg +=
        '<g data-element="' +
        v.id +
        '/floor/' +
        f.id +
        '/room/' +
        r.id +
        '"><rect x="' +
        (30 + x * 1.38) +
        '" y="' +
        (42 + y * 1.5) +
        '" width="' +
        a * 1.38 +
        '" height="' +
        b * 1.5 +
        '" fill="#edf3fb" stroke="#516981" stroke-width="3"/><text x="' +
        (39 + x * 1.38) +
        '" y="' +
        (65 + y * 1.5) +
        '" font-size="12" fill="#263e61">' +
        r.kind +
        '</text></g>'
    })
    svg +=
      '<g data-element="' +
      v.id +
      '/floor/' +
      f.id +
      '/stairs"><rect x="652" y="42" width="95" height="396" fill="#dbe4ec" stroke="#516981"/>' +
      Array.from(
        { length: 28 },
        (_, i) => '<path d="M653 ' + (47 + i * 14) + 'h93" stroke="#8294a8"/>',
      ).join('') +
      '</g>'
  } else {
    const full = illustrate(model, {
      view,
      cutaway: o.view === 'cutaway',
      style: 'siteframe',
      transparent: true,
      floor: f.id,
      furnished: o.furnished ?? true,
      rooms: unit ? selected : undefined,
    })
    ;[, w, h] = full.match(/width="(\d+)" height="(\d+)"/).map(Number)
    svg = full.slice(full.indexOf('</title>') + 8, -6)
    svg = svg.replace(
      /data-room="([^"]+)"/g,
      (_, id) =>
        'data-element="' +
        v.id +
        '/floor/' +
        floors.find((l) => l.rooms.some((r) => r.id === id)).id +
        '/room/' +
        id +
        '"',
    )
  }
  const service = model.equipment.some((k) => k === 'heatPump' || k === 'ventilation') ? 1 : 0
  function point(e, q) {
    if (e !== v && e.v !== v) return null
    const floor = e.floor ?? (e.kind === 'floor' ? e : null),
      r = e.host ?? (e.kind === 'room' ? e : null)
    const i =
      floor?.index ?? (e.kind === 'basement' || e.id.endsWith('/tanks') ? -1 : floors.length)
    if (o.view === 'cutaway' && i > level) return null
    const j = r ? (unit ? subset.findIndex((s) => s.id === r.room.id) : r.j) : 0
    if (unit && (i !== level || j < 0)) return null
    const dx = e.x + q[0],
      dy = e.y + q[1],
      z = e.z + q[2]
    const u = r ? (dx - r.x) / r.w : (dx - v.x) / v.w,
      t = r ? (dy - r.y) / r.d : (dy - v.y) / v.d
    if (view === 'section') {
      const tx = e.kind === 'stairs' ? 831 : r ? 148 + (633 * (j + u)) / r.n : 144 + 738 * u
      const top = 126 + (floors.length - i) * 82
      return [
        tx,
        e.kind === 'roof'
          ? 90
          : e === v
            ? 126 + 82 * (1 + floors.length / 2)
            : top + 77 * (1 - Math.max(0, Math.min(1, (z - v.z - i * 3) / 3))),
      ]
    }
    const [x, y, a, b] = r ? dims(unit ? subset.length : r.n, j) : [0, 0, 450, 264]
    const X = x + a * u,
      Y = y + b * t
    if (view === 'floor') return [e.kind === 'stairs' ? 699 : 30 + 1.38 * X, 42 + 1.5 * Y]
    if (e.kind === 'stairs') return null
    const stack =
      o.view === 'cutaway'
        ? level - i
        : unit || e.kind === 'roof'
          ? 0
          : e.kind === 'equipment' && !e.id.endsWith('/tanks')
            ? 1
            : service + floors.length - i
    return [
      287 + ((X - Y) * Math.sqrt(3)) / 2,
      110 + 474 * stack + (X + Y) / 2 - (floor ? Math.max(0, z - floor.z) * 20 : 0),
    ]
  }
  function polygon(e) {
    if (view === 'section') {
      const a = point(e, [0, 0, 0]),
        b = point(e, [e.w, e.d, e.h])
      return a && b ? [a, [b[0], a[1]], b, [a[0], b[1]]] : []
    }
    return [
      [0, 0, 0],
      [e.w, 0, 0],
      [e.w, e.d, 0],
      [0, e.d, 0],
    ]
      .map((q) => point(e, q))
      .filter(Boolean)
  }
  return { w, h, svg, point, polygon }
}
