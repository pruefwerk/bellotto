import { parts } from '../renderers/furniture.js'
import { spin } from '../engine/polygon.js'
import { loft } from './profiles.js'

// The shared fallback uses the part order declared by furniture.js. In particular
// glass and upholstery are explicit choices, independent of the SVG palette.
function finish(kind, i) {
  switch (kind) {
    case 'chair':
      return i ? 'fabric' : 'wood'
    case 'bed':
    case 'singleBed':
    case 'cot':
    case 'bunk':
      return i % 6 === 0 ? 'oak' : i % 6 === 4 ? 'fabric' : 'linen'
    case 'table':
    case 'desk':
    case 'stool':
    case 'bench':
      return i === 4 ? 'oak' : 'wood'
    case 'wardrobe':
    case 'shelf':
    case 'dresser':
    case 'stairs':
    case 'ramp':
      return 'oak'
    case 'island':
    case 'counter':
    case 'cabinet':
      return i === 1 ? 'stone' : 'oak'
    case 'sink':
    case 'basin':
    case 'bath':
      return i === 3 ? 'metal' : i === 2 ? 'glass' : !i && kind === 'sink' ? 'oak' : 'ceramic'
    case 'shower':
      return !i ? 'ceramic' : i === 3 ? 'metal' : 'glass'
    case 'toilet':
    case 'bidet':
      return 'ceramic'
    case 'washer':
    case 'dryer':
    case 'dishwasher':
    case 'oven':
    case 'hob':
      return i === 1 ? 'screen' : 'metal'
    case 'tv':
    case 'monitor':
      return 'screen'
    case 'planter':
      return i ? 'leaf' : 'ceramic'
    case 'rug':
    case 'curtain':
      return 'fabric'
    case 'light':
    case 'picture':
      return 'linen'
    default:
      return 'metal'
  }
}

// Helpers keep all authored detail in physical fixture-local coordinates.
// The XY origin is the centre of its footprint, z=0 its contact plane.
function local(item, z, owner, draw, detail) {
  const { width: w, depth: d, height: h, rotation } = item
  function place(x, y, t) {
    const [dx, dy] = spin([x, y], rotation)
    return [item.x + dx, item.y + dy, z + item.z + t]
  }
  return {
    w,
    d,
    h,
    high: detail === 'high',
    box: (role, x, y, t, width, depth, height, radius = 0) =>
      draw.box(owner, role, place(x, y, t + height / 2), [width, depth, height], rotation, radius),
    shape: (role, x, y, t, mesh) => draw.shape(owner, role, mesh, place(x, y, t), rotation),
  }
}

function feet({ w, d, high, shape }, height, diameter, spread) {
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      const leg = loft(
        [diameter, diameter, height],
        [
          [0, 0.62],
          [1, 1],
        ],
        high ? 12 : 6,
        2,
        (a, b, z) => [a - (x * 0.035 * w * z) / height, b - (y * 0.035 * d * z) / height, z],
      )
      shape('wood', spread * x * w, spread * y * d, 0, leg)
    }
}

function seating(draw, sofa) {
  const { w, d, h, shape, box, high } = draw
  const cover = sofa ? 'leather' : 'fabric',
    welt = sofa ? '#914124' : '#336064'
  const n = high ? 40 : 16
  const arm = Math.min(0.14 * w, 0.2 * d),
    side = (w - arm) / 2
  feet(draw, 0.13 * h, Math.min(w, d) * 0.078, 0.395)
  box('wood', 0, 0, 0.13 * h, 0.935 * w, 0.87 * d, 0.055 * h, 0.014)
  box(cover, 0, 0, 0.185 * h, 0.97 * w, 0.956 * d, 0.155 * h, 0.036)
  box(cover, 0, -0.441 * d, 0.31 * h, 0.97 * w, 0.118 * d, 0.58 * h, 0.05)
  // Rolled arms taper towards the seat and rise towards the back.
  const roll = loft(
    [arm, 0.884 * d, 0.47 * h],
    [
      [0, 0.82],
      [0.08, 0.91],
      [0.63, 0.98],
      [0.79, 1],
      [0.9, 0.94],
      [0.97, 0.78],
      [1, 0.55],
    ],
    high ? 32 : 16,
    6,
    (x, y, z) => [x, y, z * (1 - (0.28 * y) / d)],
  )
  for (const sign of [-1, 1]) shape(cover, sign * side, 0.028 * d, 0.31 * h, roll)
  const count = sofa ? 2 : 1,
    span = (w - 2 * arm) / count
  const crown = high
    ? [
        [0, 0.67],
        [0.033, 0.88],
        [0.12, 0.96],
        [0.245, 0.99],
        [0.44, 1],
        [0.6, 1],
        [0.76, 0.985],
        [0.86, 0.945],
        [0.93, 0.84],
        [0.98, 0.56],
        [1, 0.23],
      ]
    : [
        [0, 0.76],
        [0.12, 0.96],
        [0.42, 1],
        [0.72, 0.99],
        [0.92, 0.88],
        [1, 0.24],
      ]
  for (const back of [false, true]) {
    const size = [span * 0.987, back ? 0.521 * h : 0.742 * d, back ? 0.207 * d : 0.223 * h]
    const pitch = back ? (x, y, z) => [x, z + (y * 0.2 * d) / h, -y] : undefined
    const cushion = loft(size, crown, n, 7, pitch)
    // The thin cord intersects the crown only at the two hidden edges.
    const piping =
      high &&
      loft(
        size,
        [
          [0.54, 0.99],
          [0.56, 1.005],
          [0.578, 1.009],
          [0.594, 1.005],
          [0.608, 0.99],
        ],
        n,
        7,
        pitch,
        false,
      )
    for (let i = 0; i < count; i++) {
      const center = [
        span * (i - (count - 1) / 2),
        back ? -0.42 * d : 0.12 * d,
        back ? 0.732 * h : 0.338 * h,
      ]
      shape(cover, ...center, cushion)
      if (piping) shape(welt, ...center, piping)
    }
  }
}

function occasionalTable(draw, side) {
  const { w, d, h, shape, high } = draw
  if (side) {
    shape(
      'wood',
      0,
      0,
      0,
      loft(
        [w * 0.69, d * 0.69, h],
        [
          [0, 0.96],
          [0.05, 1],
          [0.095, 0.84],
          [0.17, 0.54],
          [0.27, 0.29],
          [0.65, 0.21],
          [0.82, 0.38],
          [0.9, 0.7],
        ],
        high ? 28 : 12,
      ),
    )
  } else feet(draw, h * 0.9, 0.115 * Math.min(w, d), 0.31)
  shape(
    'oak',
    0,
    0,
    h * 0.9,
    loft(
      [w, d, h * 0.1],
      [
        [0, 0.93],
        [0.26, 0.988],
        [0.43, 1],
        [0.86, 1],
        [1, 0.987],
      ],
      high ? 36 : 16,
      side ? 2 : 3,
    ),
  )
}

function houseplant({ w, d, h, shape, high }) {
  const n = high ? 24 : 12
  shape(
    'ceramic',
    0,
    0,
    0,
    loft(
      [0.71 * w, 0.71 * d, h * 0.29],
      [
        [0, 0.61],
        [0.06, 0.7],
        [0.78, 0.92],
        [0.83, 1],
        [0.97, 1],
        [1, 0.96],
      ],
      n,
    ),
  )
  shape(
    '#503726',
    0,
    0,
    h * 0.29,
    loft(
      [0.61 * w, 0.61 * d, 0.004 * h],
      [
        [0, 1],
        [1, 1],
      ],
      n,
    ),
  )
  shape(
    'leaf',
    0,
    0,
    0.29 * h,
    loft(
      [w * 0.044, d * 0.044, 0.51 * h],
      [
        [0, 1],
        [1, 0.57],
      ],
      8,
    ),
  )
  // Alternating curved leaves run from the stem to a turned-down tip.
  for (let i = 0; i < (high ? 17 : 10); i++) {
    const t = i / (high ? 16 : 9),
      angle = i * 2.39996
    const u = Math.cos(angle),
      v = Math.sin(angle)
    const leaf = loft(
      [0.04, 0.245, 1],
      [
        [0, 0.1],
        [0.23, 0.25],
        [0.38, 0.68],
        [0.57, 1],
        [0.73, 0.88],
        [0.9, 0.48],
        [1, 0.04],
      ],
      high ? 8 : 4,
      2,
      (x, y, z) => {
        const reach = z * (0.47 - 0.29 * t * t)
        const rise = (0.07 + 0.145 * t) * z + 0.106 * Math.sin(Math.PI * z)
        return [w * (u * reach - v * y), d * (v * reach + u * y), h * (rise - x)]
      },
    )
    shape(['leaf', '#7a9346', '#3c663c'][i % 3], 0, 0, h * (0.315 + 0.428 * t), leaf)
  }
}

export function fittings(item, z, owner, draw, detail) {
  const localDraw = local(item, z, owner, draw, detail)
  const { kind, width, depth, height } = item
  if (!item.parts) {
    if (kind === 'sofa' || kind === 'armchair') return seating(localDraw, kind === 'sofa')
    if (kind === 'sideTable' || kind === 'coffeeTable')
      return occasionalTable(localDraw, kind === 'sideTable')
    if (kind === 'plant') return houseplant(localDraw)
  }
  for (const [i, [x, y, bottom, w, d, h, color]] of (item.parts ?? parts(kind)).entries())
    localDraw.box(
      item.parts ? color : finish(kind, i),
      (x + w / 2 - 0.5) * width,
      (y + d / 2 - 0.5) * depth,
      bottom * height,
      w * width,
      d * depth,
      h * height,
    )
}
