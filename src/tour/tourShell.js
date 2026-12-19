import { compile } from '../engine/geometry.js'
import { dist, rect2 } from '../engine/polygon.js'
import { regionCells } from '../engine/regions.js'
import { unionWings } from '../engine/solid.js'
import { wallSegments } from '../renderers/walls.js'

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
    const high = room.variant === 'enclosed' ? h : Math.min(h, 1.04)
    const role = room.rail === 'timber' ? 'wood' : 'metal'
    if (room.rail === 'glass' || room.variant === 'enclosed') pane(0, length, 0.05, high)
    else if (['concrete', 'masonry'].includes(room.rail)) strip('stone', 0, length, 0, high, 0.09)
    const count = Math.min(80, Math.ceil(length / (room.rail === 'metal' ? 0.15 : 0.98)))
    for (let i = 0; i <= count; i++) {
      const s = (length * i) / count
      strip(role, s - 0.018, s + 0.018, 0, high, 0.036)
    }
    strip(role, 0, length, high, high + 0.045, 0.055)
    return
  }
  if (!op || op.kind === 'divider') {
    const extension = (p) => (room.polygon.some((q) => dist(p, q) < 1e-7) ? t / 2 : 0)
    strip('plaster', -extension(a), length + extension(b), 0, h)
    return
  }
  const window = op.kind === 'window' || op.kind === 'skylight'
  const sill = window ? Math.min(h, 0.86) : 0
  const head = Math.min(h, window || op.kind === 'balconyDoor' ? 2.16 : 2.08)
  const jamb = Math.min(0.025, length / 4)
  strip('plaster', 0, length, 0, sill)
  strip('plaster', 0, length, head, h)
  if (head <= sill) return
  const frame = window ? 'metal' : 'oak'
  for (const s of [0, length - jamb]) strip(frame, s, s + jamb, sill, head, t + 0.018)
  strip(frame, 0, length, head, Math.min(h, head + 0.045), t + 0.018)
  if (window) {
    strip('stone', -0.05, length + 0.05, sill - 0.022, sill + 0.025, t + 0.09)
    pane(jamb, length - jamb, sill + 0.025, head)
    if (length > 1.3) strip(frame, length / 2 - 0.022, length / 2 + 0.022, sill, head, 0.066)
  } else if (op.kind === 'entrance' && !op.b) {
    strip('wood', jamb, length - jamb, 0, head, 0.052)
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
      if (room.kind !== 'balcony')
        draw.face(
          owner,
          'paint',
          cell
            .slice()
            .reverse()
            .map((p) => [...p, level.z + level.height]),
          'ceiling',
        )
    }
  }
  for (const segment of wallSegments(level)) partition(draw, level, prefix, segment)
}

// The massing shell is an exterior representation. Never combine it with
// apartment glazing, whose placement can be inset from the host facade.
export function siteShell(siteDocument, draw) {
  const { doc, base } = compile(siteDocument)
  const ground = (id, role, x, y, w, d, z) =>
    draw.face(
      id,
      role,
      rect2(x, y, w, d).map((q) => [...q, z]),
    )
  ground(base.id, 'lawn', base.x, base.y, base.w, base.d, -0.08)
  const surfaces = {
    lawn: ['lawn', -0.06],
    water: ['water', -0.04],
    road: ['concrete', -0.03],
    parking: ['concrete', -0.02],
    path: ['stone', -0.01],
  }
  for (const { id, kind, x, y, width: w, depth: d } of doc.features) {
    if (kind === 'tree') {
      const r = Math.min(w, d) / 2
      const center = [x + w / 2, y + d / 2]
      draw.box(id, 'wood', [...center, r * 0.8], [r * 0.24, r * 0.24, r * 1.6])
      draw.box(id, 'leaf', [...center, r * 2.35], [w, d, 2.6 * r], 0, r)
    } else {
      const [role, z] = surfaces[kind]
      ground(id, role, x, y, w, d, z)
    }
  }
  for (const b of doc.buildings) {
    for (const face of unionWings(b)) {
      const owner = b.id + '/' + face.owner
      if (face.tag === 'roof') draw.face(owner + '/roof', 'roof', face.p, 'roof')
      else draw.face(owner, face.tag === 'wall' ? 'plaster' : 'stone', face.p)
    }
  }
}
