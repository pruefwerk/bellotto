import { outline } from '../engine/apartment.js'
import { bounds2, contains, dist, edges, mix, spin, turn } from '../engine/polygon.js'
import { holesOf, regionCells, roomContains } from '../engine/regions.js'

// The camera and the visitor share a conservative cylindrical clearance volume.
// Room solves are in level-local XY, with the elevation applied exactly once.
export function visitor({ bodyRadius = 0.22, eyeHeight = 1.5, headroom = 1.85, near = 0.05 } = {}) {
  for (const n of [bodyRadius, eyeHeight, headroom, near])
    if (!Number.isFinite(n) || n <= 0) throw Error('Invalid tour clearance')
  return {
    radius: Math.max(bodyRadius, near * 3),
    height: Math.max(headroom, eyeHeight + near * 2),
    eyeHeight,
    near,
  }
}

function distance(p, a, b) {
  const x = b[0] - a[0],
    y = b[1] - a[1]
  const u = Math.min(1, Math.max(0, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1)))
  return Math.hypot(p[0] - a[0] - u * x, p[1] - a[1] - u * y)
}

// Segment against a thickened obstacle edge. Checking the strip and round
// ends analytically also handles a long single step across a very thin wall.
export function touchesBarrier(a, b, c, d, r) {
  return (
    (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) ||
    distance(a, c, d) < r ||
    distance(b, c, d) < r ||
    distance(c, a, b) < r ||
    distance(d, a, b) < r
  )
}

export function blockers(room, body) {
  return (room.items ?? [])
    .filter((i) => i.z < body.height && i.z + i.height > 0.025)
    .map((item) => {
      const polygon = outline(item)
      return { item, polygon, sides: edges(polygon) }
    })
}

function centroid(points) {
  return [0, 1].map((k) => points.reduce((s, p) => s + p[k], 0) / points.length)
}

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const principalFixtures = [
  'sofa',
  'bed',
  'singleBed',
  'cot',
  'table',
  'desk',
  'island',
  'bath',
  'armchair',
]
function subjects(room, level) {
  const features = (room.items ?? [])
    .filter((i) => i.kind !== 'rug')
    .sort(byId)
    .map((i) => {
      const useful = principalFixtures.includes(i.kind)
      const area = i.width * Math.min(i.height, 1.6)
      return {
        point: [i.x, i.y],
        z: i.z + Math.min(i.height * 0.7, 1.25),
        item: i,
        // A table seats people on either side. Penalising its reverse side
        // can promote a window even with the whole table in the foreground.
        front: useful && i.kind !== 'table' && spin([0, 1], i.rotation),
        width: Math.max(i.width, i.depth),
        value: (useful ? 3 : 1) * Math.min(1.6, Math.sqrt(area)),
      }
    })
  for (const op of level.openings.filter((o) => o.a === room.id || o.b === room.id).sort(byId))
    if (op.kind !== 'divider')
      features.push({
        point: mix(op.start, op.end, 0.5),
        opening: op,
        z: 1.28,
        width: dist(op.start, op.end),
        value: ['window', 'balconyDoor'].includes(op.kind) ? 1.2 : 0.58,
      })
  return features
}

// A subject hidden behind a return wall or another tall fixture must not
// improve the score. A low foreground object can still frame the subject.
function visible(p, subject, walls, solids, eye) {
  const q = subject.point
  if (
    walls.some(
      ([a, b]) => turn(a, b, p) * turn(a, b, q) < -1e-10 && turn(p, q, a) * turn(p, q, b) < 0,
    )
  )
    return false
  return !solids.some(({ item, sides }) => {
    if (item === subject.item) return false
    const t =
      ((item.x - p[0]) * (q[0] - p[0]) + (item.y - p[1]) * (q[1] - p[1])) / (dist(p, q) ** 2 || 1)
    const z = eye + (subject.z - eye) * Math.min(1, Math.max(0, t))
    return (
      z > item.z &&
      z < item.z + item.height &&
      sides.some(([a, b]) => touchesBarrier(p, q, a, b, 0.005))
    )
  })
}

function compose(p, obstacles, walls, features, body, margin, entry) {
  let score = -Infinity,
    target,
    focus
  const views = features.flatMap((s) => {
    const d = dist(s.point, p)
    if (d < 0.3 || !visible(p, s, walls, obstacles, body.eyeHeight)) return []
    const x = (s.point[0] - p[0]) / d,
      y = (s.point[1] - p[1]) / d
    const front = s.front ? -x * s.front[0] - y * s.front[1] : 0
    // Prefer a three-quarter view from the front and leave framing space.
    const facing = s.front ? 1 - 0.7 * Math.abs(0.88 - front) : 0.85
    const size = Math.min(d / Math.max(1.8, s.width * 1.14), (s.width + 2) / d, 1)
    return [{ s, d, x, y, weight: s.value * size * Math.max(0.2, facing) }]
  })
  for (const v of views) {
    const coverage = views.reduce(
      (sum, u) => sum + (u === v ? 0 : u.weight * Math.max(0, 2 * (u.x * v.x + u.y * v.y) - 1)),
      0,
    )
    const value = v.weight + coverage * 0.28 + Math.min(v.d, 3) * 0.1
    if (value <= score) continue
    score = value
    const { point, z } = v.s
    focus = [...point, z]
    target = [...point, Math.max(body.eyeHeight - v.d * 0.49, Math.min(body.eyeHeight, z + 0.14))]
  }
  if (!target) return null
  return { p, target, focus, score: score + Math.min(margin, 0.55) * 0.32 + entry * 0.09 }
}

function solve(room, level, body, override, toLocal, reachable) {
  const [x, y, w, d] = bounds2(room.polygon)
  const walls = [room.polygon, ...holesOf(room)].flatMap(edges)
  const obstacles = blockers(room, body)
  const features = subjects(room, level)
  const cells = regionCells(room).map(centroid)
  const center = [x + w / 2, y + d / 2]
  const focus = roomContains(room, center, false) ? center : cells[0]
  const unavailable = (reason) => ({ focus: [...focus, level.z], reason })
  const pad = body.radius + 0.08
  function clearance(p) {
    if (!roomContains(room, p, false)) return -1
    let margin = Infinity
    for (const [a, b] of walls) margin = Math.min(margin, distance(p, a, b) - 0.08)
    for (const { polygon, sides } of obstacles) {
      if (contains(polygon, p)) return -1
      for (const [a, b] of sides) margin = Math.min(margin, distance(p, a, b))
    }
    return margin
  }
  if (override !== undefined) {
    const vector = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite)
    if (
      !vector(override?.eye) ||
      !vector(override?.target) ||
      dist(override.eye, override.target) < 0.01 ||
      (override.fov !== undefined &&
        (!Number.isFinite(override.fov) || override.fov < 25 || override.fov > 100))
    )
      throw Error('Invalid tour override for ' + room.id)
    const p = toLocal(override.eye)
    if (
      p[2] - level.z <= body.near ||
      p[2] - level.z + body.near * 2 >= level.height ||
      level.height < body.height ||
      clearance(p) < body.radius
    )
      throw Error('Insufficient clearance for tour override ' + room.id)
    return { focus: toLocal(override.target) }
  }
  if (level.height < body.height) return unavailable('Insufficient headroom')
  if (Math.min(w, d) < pad * 2) return unavailable('Room too narrow')
  const candidates = [],
    entries = []
  for (const { point, opening } of features) {
    if (!opening || ['window', 'skylight'].includes(opening.kind)) continue
    const [a, b] = [opening.start, opening.end]
    const len = dist(a, b)
    entries.push(point)
    for (const sign of [-1, 1]) {
      const k = (sign * (pad + 0.18)) / len
      candidates.push([point[0] - (b[1] - a[1]) * k, point[1] + (b[0] - a[0]) * k])
    }
  }
  // Include cell centers and edge samples in addition to the grid. Long
  // rooms and small off-axis alcoves can be narrower than a grid step.
  for (const [a, b] of walls) {
    const len = dist(a, b)
    const p = mix(a, b, 0.5)
    candidates.push([
      p[0] - ((b[1] - a[1]) * (pad + 0.02)) / len,
      p[1] + ((b[0] - a[0]) * (pad + 0.02)) / len,
    ])
  }
  candidates.push(...cells)
  const grid = (size, i) => pad + (size - 2 * pad) * (0.01 + (0.98 * i) / 8)
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 9; j++) candidates.push([x + grid(w, i), y + grid(d, j)])
  const views = []
  for (const p of candidates) {
    const margin = clearance(p)
    if (margin < body.radius) continue
    const entry = entries.some((q) => dist(p, q) < 1.2) ? 1 : 0
    const view = compose(p, obstacles, walls, features, body, margin, entry)
    if (view) views.push(view)
    else {
      const q = [focus, ...cells]
        .filter((q) => dist(p, q) > 0.01)
        .sort((a, b) => dist(p, b) - dist(p, a))
        .find((q) => visible(p, { point: q, z: 1 }, walls, obstacles, body.eyeHeight))
      if (q)
        views.push({
          p,
          target: [...q, body.eyeHeight * 0.8],
          focus: [...q, 1],
          score: -1 + Math.min(1, dist(p, q) / 4),
        })
    }
  }
  if (!views.length) return unavailable('No clear eye position')
  views.sort((a, b) => b.score - a.score)
  // Keep the strongest framing that can be walked to. Isolated rooms
  // still need a stop for an explicit direct visit.
  const best = (reachable && views.find((v) => reachable(room.id, v.p))) || views[0]
  const poses = [best]
  for (const v of views) {
    if (poses.every((u) => dist(v.p, u.p) > 0.65)) poses.push(v)
    if (poses.length === 3) break
  }
  return {
    poses: poses.map((v) => ({
      eye: [...v.p, level.z + body.eyeHeight],
      target: [v.target[0], v.target[1], v.target[2] + level.z],
    })),
    focus: [best.focus[0], best.focus[1], best.focus[2] + level.z],
  }
}

export function roomStops(level, prefix, toWorld, options = {}) {
  const body = visitor(options)
  return level.spaces
    .slice()
    .sort(byId)
    .map((room) => {
      const id = prefix + room.id
      const override = Object.hasOwn(options.overrides ?? {}, id)
        ? (options.overrides[id] ?? null)
        : undefined
      const {
        poses = [],
        reason,
        focus,
      } = solve(room, level, body, override, options.toLocal ?? ((p) => p), options.reachable)
      const [pose, ...alternatives] = override
        ? [{ eye: [...override.eye], target: [...override.target] }]
        : poses.map((v) => ({ eye: toWorld(v.eye), target: toWorld(v.target) }))
      const name =
        room.name ??
        (room.kind === 'wc'
          ? 'WC'
          : room.kind[0].toUpperCase() +
            room.kind.slice(1).replace(/[A-Z]/g, (m) => ' ' + m.toLowerCase()))
      return {
        id,
        kind: 'room',
        roomKind: room.kind,
        name,
        element: id,
        ...pose,
        focus: toWorld(focus),
        available: !!pose,
        ...(reason ? { reason } : {}),
        alternatives,
        fov: override?.fov ?? 62,
      }
    })
}
