import { holesOf } from '../engine/regions.js'
import { bounds2, contains, dist, edges } from '../engine/polygon.js'
import { outline } from '../engine/apartment.js'

// A clear label must fit wholly inside its projected room, including around
// a concave notch. Intersect the perimeter against a padded label rectangle.
function crosses(a, b, box) {
  let min = 0,
    max = 1
  for (let k = 0; k < 2; k++) {
    const d = b[k] - a[k]
    if (!d) {
      if (a[k] < box[k] || a[k] > box[k + 2]) return false
      continue
    }
    const t = (box[k] - a[k]) / d,
      u = (box[k + 2] - a[k]) / d
    min = Math.max(min, Math.min(t, u))
    max = Math.min(max, Math.max(t, u))
    if (min > max) return false
  }
  return true
}
function boxOf(points) {
  const [x, y, w, h] = bounds2(points)
  return [x, y, x + w, y + h]
}
export function placeRoomLabel(room, name, level, project, showFurniture) {
  const ring = room.polygon.map(project),
    holes = holesOf(room).map((p) => p.map(project)),
    segments = [ring, ...holes].flatMap(edges)
  const [x, y, w, h] = bounds2(ring)
  const objects = showFurniture ? (room.items ?? []).map((i) => boxOf(outline(i).map(project))) : []
  for (const op of level.openings) {
    if (!['door', 'entrance', 'balconyDoor'].includes(op.kind)) continue
    const p = project(op.hinge === 'right' ? op.end : op.start),
      q = project(op.hinge === 'right' ? op.start : op.end)
    const k = op.swing === 'out' ? -1 : 1,
      dx = q[0] - p[0],
      dy = q[1] - p[1]
    if (!dx || !dy) objects.push(boxOf([p, q, [p[0] - k * dy, p[1] + k * dx]]))
    else {
      const r = dist(p, q)
      objects.push([p[0] - r, p[1] - r, p[0] + r, p[1] + r])
    }
  }
  // Try larger labels first. Resolve equal distances by scan order. A long
  // label can be absent, rather than obscuring a fixture or crossing a wall.
  for (const size of [22, 18, 14]) {
    const width = Math.ceil(name.length * 0.66 * size + 14),
      height = size + 12
    const rangeX = w - width - 16,
      rangeY = h - height - 16
    if (rangeX < 0 || rangeY < 0) continue
    let best = Infinity,
      chosen
    for (let i = -5; i <= 5; i++)
      for (let j = -5; j <= 5; j++) {
        const dx = (i * rangeX) / 10,
          dy = (j * rangeY) / 10,
          score = dx * dx + dy * dy
        if (score >= best) continue
        const cx = x + w / 2 + dx,
          cy = y + h / 2 + dy
        const left = cx - width / 2,
          top = cy - height / 2
        const padded = [left - 6, top - 6, left + width + 6, top + height + 6]
        if (
          objects.some(
            (b) => padded[0] < b[2] && b[0] < padded[2] && padded[1] < b[3] && b[1] < padded[3],
          )
        )
          continue
        if (
          !contains(ring, [cx, cy]) ||
          holes.some((p) => contains(p, [cx, cy])) ||
          segments.some(([a, b]) => crosses(a, b, padded))
        )
          continue
        best = score
        chosen = { size, box: [left, top, left + width, top + height] }
      }
    if (chosen) return chosen
  }
}
