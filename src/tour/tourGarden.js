import { loft } from './profiles.js'

// Vary the silhouette by owner, not iteration order. Reuse a single crown
// profile for the branch tips. The trees remain inside their site footprints.
function tree(draw, { id, x, y, width: w, depth: d }, detail) {
  let seed = 13
  for (const c of id) seed = (seed * 31 + c.charCodeAt(0)) % 2147483647
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const r = Math.min(w, d) * 0.5,
    high = detail === 'high' && r > 0.4,
    h = r * (r < 0.4 ? 1.55 + random() * 0.62 : 2.5 + random() * 1.8)
  const cx = x + w / 2,
    cy = y + d / 2
  const stem = loft(
    [r * 0.19, r * 0.19, h * 0.8],
    [
      [0, 1.35],
      [0.12, 0.96],
      [0.58, 0.65],
      [1, 0.26],
    ],
    8,
  )
  draw.shape(id, 'wood', stem, [cx, cy, -0.05])
  const colors =
    random() < 0.35
      ? ['#445838', '#657742', '#7a8844', '#abb360']
      : ['#234638', '#3f6245', '#527f52', '#85a85c']
  const crown = loft(
    [r * 0.85, r * 0.85, r * 0.98],
    [
      [0, 0.38],
      [0.21, 0.85],
      [0.51, 1],
      [0.85, 0.68],
      [1, 0.2],
    ],
    high ? 10 : 6,
  )
  const count = r < 0.4 ? 8 : high ? 40 : 19
  for (let i = 0; i < count; i++) {
    const t = i / count,
      a = i * 2.39996,
      u = Math.cos(a),
      v = Math.sin(a),
      z = h * ((r < 0.4 ? 0.12 : 0.41) + 0.58 * t)
    const offset = r * (0.44 + random() * 0.13) * (1 - t ** 4)
    const point = [cx + offset * u, cy + offset * v, z - r * 0.45]
    if (i < 5 && r > 0.4) {
      const arm = loft(
        [r * 0.105, r * 0.105, z - h * 0.22],
        [
          [0, 1],
          [1, 0.29],
        ],
        6,
        2,
        (a, b, c) => [
          a + (u * offset * c) / (z - h * 0.22),
          b + (v * offset * c) / (z - h * 0.22),
          c,
        ],
      )
      draw.shape(id, 'wood', arm, [cx, cy, h * 0.22])
    }
    draw.shape(id, colors[Math.floor((t * 0.67 + random() * 0.33) * 4)], crown, point, i * 39)
  }
}
export function landscape(doc, draw, bounds, detail, presentation) {
  const [x, y, , right, end] = bounds
  draw.box(
    doc.id,
    '#8e7757',
    [(x + right) / 2, (y + end) / 2, -0.42],
    [right - x + 1, end - y + 1, 0.68],
    0,
    0.09,
  )
  draw.box(
    doc.id,
    'lawn',
    [(x + right) / 2, (y + end) / 2, -0.084],
    [right - x + 0.94, end - y + 0.94, 0.08],
    0,
    0.035,
  )
  const paving = ['#d9c7aa', '#dac9b4', '#d4c3a9', '#d1bea5', '#c6b89f']
  for (const f of doc.features) {
    const { id, kind, x, y, width: w, depth: d } = f
    if (kind === 'tree') {
      tree(draw, f, detail)
      continue
    }
    const X = x + w / 2,
      Y = y + d / 2
    if (kind === 'path' && presentation) {
      const nx = Math.min(24, Math.ceil(w / 1.05)),
        ny = Math.min(24, Math.ceil(d / 0.82))
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < ny; j++) {
          const dx = w / nx,
            dy = d / ny
          draw.box(
            id,
            paving[(i + 2 * j) % 5],
            [x + dx * (i + 0.5), y + dy * (j + 0.5), -0.022],
            [dx * 0.982, dy * 0.982, 0.046],
          )
        }
    } else {
      const [role, z] = {
        path: ['stone', -0.005],
        road: ['concrete', -0.02],
        parking: ['concrete', -0.018],
        water: ['water', -0.009],
        lawn: ['lawn', -0.03],
      }[kind]
      draw.box(id, role, [X, Y, z - 0.025], [w, d, 0.05])
    }
    if (kind === 'water' && presentation) {
      for (const sign of [-1, 1]) {
        draw.box(id, '#f2dfba', [X, Y + (sign * d) / 2, 0.016], [w + 0.19, 0.106, 0.08], 0, 0.01)
        draw.box(id, '#f2dfba', [X + (sign * w) / 2, Y, 0.016], [0.106, d, 0.08], 0, 0.01)
      }
    }
  }
}
