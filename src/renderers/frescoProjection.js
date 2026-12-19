import { group, path } from './symbols.js'

// All three coordinates are measured from the back left corner. Positive y
// points towards the front windows, positive z points up from the parquet.
const across = [1, -0.29]
const forward = [0.8, 0.44]
const round = (value) => Math.round(value * 100) / 100
export const project = (x, y, z = 0) => [
  round(x + forward[0] * y),
  round(across[1] * x + forward[1] * y - z),
]
export const at = (x, y, z, body, scale = 1) => group(...project(x, y, z), body, scale)
const plane = (u, v, body) =>
  '<g transform="matrix(' + [...u, ...v, 0, 0].join(' ') + ')">' + body + '</g>'
export const horizontal = (body) => plane(across, forward, body)
export const vertical = (body) => plane(across, [0, 1], body)
export const returnWall = (body) => plane(forward, [0, 1], body)
export const roomDepth = 240
export const fromRear = (body) => at(0, -roomDepth, 0, body)

export function edge(points, color, width = 1) {
  return path('M' + points.map((p) => project(...p)).join('L'), 'none', color, width)
}

// A viewer sees the top, front and left return. Paint the silhouette behind
// all three faces so rounded corners never leave a gap between cushions.
export function block(x, y, z, w, d, h, [top, front, side], stroke = '#60341d', radius = 0) {
  const corner = (u, v, t) => project(x + u * w, y + v * d, z + t * h)
  const rearLeft = corner(0, 0, 1),
    rearRight = corner(1, 0, 1),
    frontRight = corner(1, 1, 1),
    frontLeft = corner(0, 1, 1)
  const baseRear = corner(0, 0, 0),
    baseLeft = corner(0, 1, 0),
    baseRight = corner(1, 1, 0)
  function face(points, fill) {
    if (!radius) return path('M' + points.join('L') + 'Z', fill, stroke, 0.8)
    const near = (p, q) => {
      const t = Math.min(0.46, radius / Math.hypot(p[0] - q[0], p[1] - q[1]))
      return p.map((v, k) => round(v + (q[k] - v) * t))
    }
    const contour = points.map((p, j) => {
      const last = points[(j + points.length - 1) % points.length],
        next = points[(j + 1) % points.length]
      return near(p, last) + 'Q' + p + ' ' + near(p, next)
    })
    return path('M' + contour.join('L') + 'Z', fill, stroke, 0.72)
  }
  return (
    (radius ? face([rearLeft, rearRight, frontRight, baseRight, baseLeft, baseRear], side) : '') +
    face([rearLeft, frontLeft, baseLeft, baseRear], side) +
    face([frontLeft, frontRight, baseRight, baseLeft], front) +
    face([rearLeft, rearRight, frontRight, frontLeft], top)
  )
}
