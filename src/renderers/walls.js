import { holesOf } from '../engine/regions.js'
import { edges, dist, shared, mix, epsilon, bounds2 } from '../engine/polygon.js'

// Each segment retains the winding of the first interior room.
// Split adjoining edges at T junctions, changes of neighbour and opening jambs.
export function wallSegments(level) {
  const result = []
  const sides = level.spaces.flatMap((room) =>
    [room.polygon, ...holesOf(room).map((p) => p.slice().reverse())].flatMap((p) =>
      edges(p).map(([a, b]) => ({ a, b, room })),
    ),
  )
  const order = new Map(
    level.spaces.map((s, i) => [s, i + (s.kind === 'balcony' ? level.spaces.length : 0)]),
  )
  for (const { a, b, room } of sides) {
    const length = dist(a, b),
      cuts = [0, 1],
      records = []
    function include(c, d, info) {
      const span = shared(a, b, c, d)
      if (!span) return
      const [lo, hi] = span.map((q) => dist(a, q) / length)
      cuts.push(lo, hi)
      records.push({ lo, hi, ...info })
    }
    for (const side of sides) if (side.room !== room) include(side.a, side.b, { other: side.room })
    for (const op of level.openings)
      if (op.a === room.id || op.b === room.id) include(op.start, op.end, { op })
    cuts.sort((x, y) => x - y)
    for (let i = 1; i < cuts.length; i++) {
      const lo = cuts[i - 1],
        hi = cuts[i],
        mid = (lo + hi) / 2
      if ((hi - lo) * length < epsilon) continue
      const matches = records.filter((r) => r.lo < mid && r.hi > mid)
      const other = matches.find((r) => r.other)?.other
      if (other && order.get(other) < order.get(room)) continue
      const op = matches.find((r) => r.op)?.op
      result.push({ a: mix(a, b, lo), b: mix(a, b, hi), room, other, op })
    }
  }
  return result
}

// Vertical geometry in level-local metres. Each callback supplies an oriented prism.
export function wallGeometry(segment, l, raw, o, emit) {
  const { a, b, room, other, op } = segment
  const length = dist(a, b),
    dx = (b[0] - a[0]) / length,
    dy = (b[1] - a[1]) / length
  const back = raw(b)[0] - raw(a)[0] > 1e-8
  const section = o.view === 'section',
    inside = other && other.kind !== 'balcony'
  const full = o.view === 'cutaway',
    t = inside ? 0.105 : 0.16
  const height = Math.min(
    l.height,
    o.walls === 'low'
      ? 0.24
      : section || o.walls === 'full'
        ? l.height
        : inside
          ? full
            ? 1.12
            : 0.64
          : back
            ? full
              ? l.height
              : 2.4
            : 0.22,
  )
  const wall = inside ? '#e1e9f1' : '#edf2f7',
    frame = '#84a0b6',
    glass = '#b1d9e8'
  const prism = (start, end, z, top, width, color, alpha = 1) => {
    if (top - z < 1e-6 || end - start < 1e-6) return
    const pt = (s, k) => [a[0] + s * dx - k * dy, a[1] + s * dy + k * dx],
      r = width / 2
    emit([pt(start, -r), pt(end, -r), pt(end, r), pt(start, r)], z, top - z, color, alpha)
  }
  if (room.kind === 'balcony') {
    const enclosed =
      room.variant === 'enclosed' || (room.variant === 'loggia' && Math.abs(dx) < 0.001)
    const h = enclosed ? l.height : 1.04
    const c =
      {
        timber: '#b99472',
        metal: '#68849a',
        glass: '#a3cedd',
        masonry: '#c4a69a',
        concrete: '#b6c4ce',
      }[room.rail] ?? '#869eae'
    if (enclosed || ['glass', 'masonry', 'concrete'].includes(room.rail))
      prism(0, length, 0, h, 0.045, c, enclosed || room.rail === 'glass' ? 0.4 : 1)
    const n = Math.min(80, Math.ceil(length / (room.rail === 'metal' ? 0.2 : 0.92)))
    for (let j = 0; j <= n; j++) {
      const pos = (length * j) / n
      prism(pos - 0.022, pos + 0.022, 0, h, 0.044, c)
    }
    if (['horizontal', 'perforated'].includes(room.rail))
      for (let j = 1; j <= 4; j++) prism(0, length, j * 0.19, j * 0.19 + 0.022, 0.025, c)
    if (room.variant === 'supported' && Math.abs(a[1] - bounds2(room.polygon)[1]) > 0.1)
      prism(-0.08, 0.08, -0.85, 0, 0.16, frame)
    prism(-0.02, length + 0.02, h, h + 0.052, 0.055, '#69899a')
    return
  }
  const alpha = section ? 0.34 : 1
  if (!op || op.kind === 'divider') {
    // Stop at opening jambs, extending only true corners.
    const corner = (q) => room.polygon.some((v) => dist(v, q) < epsilon)
    prism(corner(a) ? -t / 2 : 0, corner(b) ? length + t / 2 : length, 0, height, t, wall, alpha)
    return
  }
  const win = ['window', 'skylight', 'balconyDoor'].includes(op.kind)
  const sill = win && op.kind !== 'balconyDoor' ? 0.86 : 0,
    head = win ? 2.16 : 2.08
  if (sill) prism(0, length, 0, Math.min(sill, height), t, wall, alpha)
  if (height > head) prism(0, length, head, height, t, wall, alpha)
  if (!sill) prism(0, length, 0, 0.016, t, '#c7b9a6')
  if (win && height > sill && (sill || height > 0.25)) {
    const high = Math.min(head, height)
    prism(0, length, sill, high, 0.025, glass, 0.6)
    prism(0, length, sill, sill + 0.05, t + 0.045, '#f8fafc')
    prism(0, length, high - 0.045, high, 0.08, frame)
    for (const j of [0, 0.5, 1])
      prism(length * j - 0.024, length * j + 0.024, sill, high, 0.08, frame)
  }
}
