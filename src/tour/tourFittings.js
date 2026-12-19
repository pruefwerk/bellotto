import { parts } from '../renderers/furniture.js'
import { spin } from '../engine/polygon.js'
import { loft } from './profiles.js'

const straight = [
  [0, 1],
  [1, 1],
]
const bevel = [
  [0, 0.965],
  [0.2, 1],
  [0.8, 1],
  [1, 0.965],
]
const pad = [
  [0, 0.72],
  [0.13, 0.955],
  [0.39, 1],
  [0.62, 1],
  [0.83, 0.937],
  [0.965, 0.71],
  [1, 0.24],
]

// Helpers keep all authored detail in physical fixture-local coordinates.
// The XY origin is the centre of its footprint, z=0 its contact plane.
function local(item, z, owner, draw, detail) {
  const { width: w, depth: d, height: h, rotation } = item
  function place(x, y, t) {
    const [dx, dy] = spin([x, y], rotation)
    return [item.x + dx, item.y + dy, z + item.z + t]
  }
  // Panel and turn use fractions of the envelope. Their z value is the bottom.
  const panel = (role, x, y, b, a, e, c) =>
    draw.box(owner, role, place(x * w, y * d, (b + c / 2) * h), [a * w, e * d, c * h], rotation)
  const turn = (role, x, y, b, a, e, c, profile = straight, power = 2, segments = 20, warp) =>
    draw.shape(
      owner,
      role,
      loft(
        [a * w, e * d, c * h],
        profile,
        detail === 'high' ? segments : Math.max(8, Math.floor(segments / 8) * 4),
        power,
        warp,
      ),
      place(x * w, y * d, b * h),
      rotation,
    )
  return {
    owner,
    panel,
    turn,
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
          [0, 0.75],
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
      8,
      2,
      (x, y, z) => {
        const run = 0.47 - 0.29 * t * t,
          climb = 0.07 + 0.145 * t
        const slope = climb + 0.106 * Math.PI * Math.cos(Math.PI * z)
        const offset = x / Math.hypot(run, slope)
        const reach = z * run + offset * slope
        const rise = climb * z + 0.106 * Math.sin(Math.PI * z) - offset * run
        return [w * (u * reach - v * y), d * (v * reach + u * y), h * rise]
      },
    )
    shape(['leaf', '#7a9346', '#3c663c'][i % 3], 0, 0, h * (0.315 + 0.428 * t), leaf)
  }
}

function joinery(draw, kind) {
  const { w, d, h, panel, turn } = draw
  const chair = kind === 'chair',
    stool = kind === 'stool'
  const seat = chair ? 0.46 : 0.9
  feet(draw, seat * h, Math.min(w, d) * 0.105, 0.38)
  if (stool) turn('oak', 0, 0, seat, 1, 1, 1 - seat, bevel, 2, 28)
  else if (chair) {
    panel('wood', 0, 0, seat, 0.93, 0.9, 0.047)
    turn('fabric', 0, 0.045, 0.5, 0.96, 0.89, 0.091, pad, 5, 24)
    // Bent plywood wraps around either side of the sitter.
    for (const sign of [-1, 1])
      turn('wood', 0.36 * sign, -0.366, 0.46, 0.072, 0.077, 0.49, straight, 2, 12, (x, y, z) => [
        x,
        y - (0.041 * d * z) / h,
        z,
      ])
    // Sweep across the chair so each end cap stays planar.
    const back = [
      [0, 0.82],
      [0.04, 1],
      [0.2, 1],
      [0.36, 1],
      [0.5, 1],
      [0.64, 1],
      [0.8, 1],
      [0.96, 1],
      [1, 0.82],
    ]
    draw.shape(
      'oak',
      0,
      -0.441 * d,
      0.88 * h,
      loft([0.109 * d, 0.24 * h, w], back, draw.high ? 20 : 8, 6, (y, z, t) => {
        const x = t / w - 0.5
        return [w * x, y + d * (0.65 * x * x + 0.009 - (0.09 * z) / h), z]
      }),
    )
  } else {
    panel('wood', 0, 0, 0.81, 0.82, 0.82, 0.12)
    turn('oak', 0, 0, seat, 1, 1, 1 - seat, bevel, kind === 'desk' ? 15 : 7, 40)
    if (kind === 'desk') panel('wood', -0.29, 0.1, 0.72, 0.36, 0.68, 0.13)
  }
}

function bedding(draw, kind) {
  const { panel, turn, w, d, h, high } = draw
  const cot = kind === 'cot',
    bunk = kind === 'bunk'
  const width = cot || bunk ? 0.88 : 0.99
  const height = bunk ? 0.245 : cot ? 0.41 : 0.835
  if (bunk || cot) {
    for (const sign of [-1, 1]) {
      for (const side of [-1, 1]) panel('wood', sign * 0.475, side * 0.48, 0, 0.05, 0.04, 1)
      if (cot)
        for (let i = 0; i < 11; i++)
          panel('oak', 0.47 * sign, 0.081 * (i - 5), 0.26, 0.031, 0.018, 0.69)
      panel('oak', sign * 0.47, 0, 0.94, 0.045, 0.99, 0.06)
      panel('oak', 0, 0.48 * sign, cot ? 0.24 : 0.74, 0.91, 0.032, cot ? 0.76 : 0.26)
    }
    if (bunk) {
      for (const y of [0.23, 0.4]) panel('wood', 0.474, y, 0, 0.046, 0.023, 0.95)
      for (let i = 1; i < 6; i++) panel('wood', 0.474, 0.315, 0.142 * i, 0.04, 0.16, 0.018)
    }
  } else {
    // A recessed continuous plinth keeps supports visible at standing eye height.
    panel('wood', 0, 0, 0, 0.935, 0.864, 0.18)
    panel('oak', 0, 0, 0.12, 0.95, 0.88, 0.036)
    panel('oak', 0, -0.475, 0.13, 1, 0.05, 0.87)
  }
  const [cover, throwColor] = kind === 'singleBed' ? ['#92a189', '#9b4f35'] : ['fabric', '#ca7645']
  for (const z of bunk ? [0.075, 0.664] : [cot ? 0.155 : 0]) {
    const a = height
    const base = !cot && !bunk ? 0.18 : 0
    panel('wood', 0, 0, z + base, 0.995 * width, 0.92, 0.494 * a - base)
    if (bunk || cot)
      for (const sign of [-1, 1]) {
        panel('wood', sign * 0.46, 0, z, 0.055, 0.96, 0.46 * a)
      }
    turn('linen', 0, 0.006, z + 0.49 * a, width * 0.975, 0.91, 0.326 * a, bevel, 12, 32)
    const n = kind === 'bed' ? 2 : 1
    for (let i = 0; i < n; i++)
      turn(
        'linen',
        0.458 * (i - (n - 1) / 2),
        -0.333,
        z + 0.793 * a,
        n === 2 ? 0.441 : 0.74,
        0.218,
        0.358 * a,
        pad,
        4,
        high ? 40 : 32,
        (x, y, t) => [x, y, t - (0.18 * a * h * y) / d],
      )
    if (!cot && !bunk)
      turn(
        throwColor,
        0,
        -0.217,
        z + 0.875 * a,
        n === 2 ? 0.37 : 0.52,
        0.128,
        0.312 * a,
        pad,
        4,
        24,
      )
    // A soft edge falls past the mattress. Low crests break the folded edge.
    const drape = (x, y, t) => [
      x,
      y,
      t -
        h *
          a *
          (0.145 * (x / (w * 0.5 * width)) ** 8 +
            0.06 * (y / (d * 0.345)) ** 8 -
            0.016 * Math.sin((22 * x) / w + (4 * y) / d)),
    ]
    turn(cover, 0, 0.133, z + 0.78 * a, width, 0.684, 0.264 * a, pad, 10, 48, drape)
    turn('linen', 0, -0.126, z + 1.003 * a, width * 0.99, 0.104, 0.116 * a, pad, 8, 40, drape)
    // A folded wool throw crosses the foot and turns down along the mattress.
    // Sweep across the bed to keep each section planar as the fabric curves.
    const wrap = (color, y, depth, rise, bottom) => {
      const rows = high ? 20 : 10
      const rings = Array.from({ length: rows + 1 }, (_, i) => [i / rows, 1])
      const mesh = loft(
        [depth * d, rise * a * h, width * w],
        rings,
        high ? 16 : 8,
        6,
        (v, t, u) => {
          const x = u - 0.5 * width * w
          return drape(x, v, t - 0.09 * h * a * ((2 * x) / (w * width)) ** 10)
        },
      )
      draw.shape(color, 0, y * d, (z + a * bottom) * h, mesh)
    }
    wrap(throwColor, 0.298, 0.205, 0.135, 1.052)
    if (high || !bunk) for (const y of [0.344, 0.36]) wrap('#efd3a1', y, 0.009, 0.018, 1.119)
  }
}

function drawers({ panel }, cols, rows, top, face = 'oak') {
  panel('wood', 0, 0, 0, 0.91, 0.78, 0.09)
  panel('wood', 0, -0.046, 0.085, 1, 0.908, top - 0.085)
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const x = (i + 0.5) / cols - 0.5,
        height = (top - 0.092) / rows,
        base = 0.09 + height * j
      panel(face, x, 0.433, base, 0.985 / cols, 0.05, height * 0.985)
      const handleX = cols === 1 ? x : x + (i % 2 === 0 ? 0.37 : -0.37) / cols
      panel('brass', handleX, 0.478, base + height * 0.648, 0.03, 0.044, 0.142 * height)
    }
}

function storage(draw, kind) {
  const { panel } = draw
  if (kind === 'shelf') {
    for (const sign of [-1, 1]) panel('oak', sign * 0.48, 0, 0, 0.04, 1, 1)
    panel('wood', 0, -0.47, 0, 0.93, 0.06, 1)
    for (let i = 0; i <= 5; i++) panel('oak', 0, 0, 0.196 * i, 0.923, 0.99, 0.02)
  } else {
    drawers(draw, kind === 'wardrobe' ? 4 : 2, kind === 'dresser' ? 3 : 1, 0.97)
    panel('oak', 0, 0, 0.97, 1, 1, 0.03)
  }
}

function kitchen(draw, kind) {
  const { w, d, h, panel, turn, shape, high } = draw
  if (kind === 'fridge') {
    panel('metal', 0, -0.065, 0, 1, 0.87, 1)
    for (const [b, r] of [
      [0.016, 0.31],
      [0.332, 0.663],
    ]) {
      panel('#d4dbd9', 0, 0.399, b, 0.99, 0.114, r)
      panel('metal', -0.373, 0.476, b + r * 0.37, 0.044, 0.047, Math.min(0.185, r * 0.5))
    }
    return
  }
  if (kind === 'hood') {
    panel('metal', 0, 0, 0, 1, 1, 0.23)
    panel('metal', 0, -0.14, 0.23, 0.49, 0.59, 0.77)
    return
  }
  const top = 0.94
  if (['counter', 'island', 'sink', 'cabinet', 'hob'].includes(kind)) {
    drawers(
      draw,
      kind === 'island' ? 4 : 1,
      kind === 'counter' || kind === 'hob' ? 3 : 1,
      kind === 'sink' ? 0.818 : top,
      'paint',
    )
  } else {
    const laundry = kind === 'washer' || kind === 'dryer'
    panel('metal', 0, -0.045, 0, 1, 0.91, top)
    panel('#d0d5d3', 0, 0.429, 0.04, 0.989, 0.062, 0.885)
    panel('screen', 0, 0.463, 0.775, 0.91, 0.012, 0.124)
    for (const sign of [-1, 1]) panel('brass', sign * 0.372, 0.478, 0.807, 0.053, 0.025, 0.054)
    if (laundry) {
      const size = Math.min(0.748 * w, 0.52 * h)
      for (const [role, scale, y] of [
        ['metal', 1, 0.46],
        ['screen', 0.842, 0.479],
      ])
        shape(
          role,
          0,
          d * y,
          h * 0.412,
          loft([size * scale, size * scale, d * 0.019], bevel, high ? 32 : 16, 2, (x, y, z) => [
            x,
            z,
            -y,
          ]),
        )
    } else {
      if (kind === 'oven') {
        panel('screen', 0, 0.463, 0.101, 0.899, 0.018, 0.56)
        panel('#324649', 0, 0.473, 0.177, 0.731, 0.004, 0.377)
      }
      panel('metal', 0, 0.479, 0.695, 0.733, 0.042, 0.032)
    }
  }
  if (kind === 'sink') {
    panel('stone', 0, 0, 0.818, 1, 1, 0.036)
    turn('metal', 0, 0.05, 0.854, 0.875, 0.811, 0.084, bowl, 6, 28)
    faucet(draw, 0.85)
    return
  }
  if (kind === 'hob') {
    panel('screen', 0, 0, top, 1, 1, 0.038)
    for (const x of [-0.23, 0.23])
      for (const y of [-0.23, 0.23]) {
        turn('metal', x, y, 0.978, 0.365, 0.365, 0.014)
        turn('screen', x, y, 0.989, 0.337, 0.337, 0.011)
      }
  } else panel('stone', 0, 0, top, 1, 1, 0.06)
}

const bowl = [
  [0, 0.566],
  [0.17, 0.77],
  [0.76, 0.986],
  [0.927, 1],
  [1, 0.982],
  [1, 0.896],
  [0.88, 0.872],
  [0.42, 0.755],
  [0.226, 0.637],
  [0.204, 0.438],
]
function faucet({ panel, turn }, bottom) {
  turn('brass', 0, -0.407, bottom, 0.056, 0.067, 1 - bottom)
  panel('brass', 0, -0.287, 0.968, 0.044, 0.266, 0.032)
  panel('brass', 0, -0.173, 0.931, 0.044, 0.044, 0.038)
}

function plumbing(draw, kind) {
  const { panel, turn } = draw
  if (kind === 'shower') {
    panel('stone', 0, 0, 0, 1, 1, 0.044)
    panel('glass', -0.493, 0, 0.044, 0.014, 1, 0.956)
    panel('glass', 0, -0.493, 0.044, 1, 0.014, 0.956)
    turn('metal', 0, -0.423, 0.38, 0.034, 0.034, 0.58)
    panel('metal', 0, -0.253, 0.949, 0.03, 0.34, 0.013)
    turn('metal', 0, -0.103, 0.925, 0.313, 0.313, 0.026)
    return
  }
  if (kind === 'toilet' || kind === 'bidet') {
    const top = kind === 'toilet' ? 0.58 : 0.833
    turn('ceramic', 0, 0.085, 0, 0.917, 0.75, top, bowl, 2.38, 36)
    if (kind === 'toilet') {
      panel('ceramic', 0, -0.332, 0, 0.865, 0.32, 0.968)
      turn('ceramic', 0, -0.332, 0.968, 0.916, 0.336, 0.032, bevel, 7, 28)
    } else {
      panel('ceramic', 0, -0.331, 0.12, 0.622, 0.294, 0.674)
      faucet(draw, 0.712)
    }
    return
  }
  const bath = kind === 'bath'
  if (!bath)
    turn('ceramic', 0, 0, 0, 0.38, 0.45, 0.67, [
      [0, 1],
      [0.12, 0.872],
      [0.64, 0.72],
      [1, 0.902],
    ])
  turn(
    'ceramic',
    0,
    0.048,
    bath ? 0 : 0.643,
    1,
    0.896,
    bath ? 0.845 : 0.219,
    bowl,
    bath ? 2.68 : 4,
    40,
  )
  faucet(draw, bath ? 0.69 : 0.677)
}

function display({ panel, owner }, kind) {
  const image = kind === 'picture',
    mirror = kind === 'mirror'
  panel(image ? 'wood' : 'metal', 0, -0.054, 0, 1, 0.892, 1)
  panel(image ? 'linen' : mirror ? '#a1bdc6' : 'screen', 0, 0.416, 0.03, 0.948, 0.054, 0.94)
  if (image) {
    let seed = 0
    for (const c of owner) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0
    const sign = seed % 2 ? 1 : -1
    panel('#dac39a', 0, 0.447, 0.112, 0.818, 0.012, 0.776)
    panel(seed % 3 ? '#a85638' : '#dc924b', -0.155 * sign, 0.458, 0.177, 0.475, 0.016, 0.65)
    panel('paint', 0.144 * sign, 0.472, 0.131, 0.44, 0.02, 0.42 + (seed % 13) * 0.02)
    panel('#f4ba67', 0.062 * sign, 0.489, 0.412, 0.16, 0.02, 0.23)
  }
}

function accessories({ panel, turn, high, w, h, d, shape }, kind) {
  if (['vent', 'heatPump', 'manifold', 'rack'].includes(kind)) {
    panel('metal', 0, -0.03, 0, 1, 0.94, 1)
    panel('screen', 0, 0.446, 0.07, 0.921, 0.012, 0.86)
    for (let i = 0; i < 8; i++) panel('stone', 0, 0.472, 0.11 + i * 0.106, 0.905, 0.056, 0.055)
  } else if (['panel', 'socket', 'switch'].includes(kind)) {
    panel('ceramic', 0, -0.11, 0, 1, 0.78, 1)
    panel(kind === 'panel' ? 'metal' : 'linen', 0, 0.39, 0.2, 0.6, 0.22, 0.6)
  } else if (kind === 'grabRail') {
    for (const side of [-1, 1]) panel('metal', side * 0.46, -0.174, 0, 0.073, 0.652, 1)
    panel('metal', 0, 0.21, 0.18, 1, 0.58, 0.64)
  } else if (kind === 'blind') {
    panel('linen', 0, -0.13, 0, 1, 0.74, 1)
    for (let i = 0; i < 12; i++) panel('ceramic', 0, 0.37, 0.036 + 0.081 * i, 1, 0.26, 0.014)
  } else if (kind === 'curtain') {
    for (let i = 0; i < 12; i++)
      turn(i % 2 ? 'linen' : '#d9c8b3', (i - 5.5) / 12, 0, 0, 1 / 12, 1, 1, straight, 2, 12)
  } else if (kind === 'rug') {
    panel('fabric', 0, 0, 0, 1, 1, 0.84)
    panel('linen', 0, 0, 0.84, 0.944, 0.929, 0.08)
    panel('fabric', 0, 0, 0.92, 0.927, 0.902, 0.08)
  } else if (kind === 'towelRail' || kind === 'radiator') {
    for (const side of [-1, 1]) panel('metal', side * 0.439, 0, 0, 0.059, 0.4, 1)
    for (let i = 0; i < 10; i++) panel('metal', 0, 0, 0.023 + 0.104 * i, 0.929, 0.31, 0.033)
  } else if (kind === 'light') {
    turn('brass', 0, 0, 0.84, 0.172, 0.172, 0.16)
    turn(
      'linen',
      0,
      0,
      0,
      1,
      1,
      0.84,
      [
        [0, 0.96],
        [0.088, 1],
        [0.69, 0.67],
        [1, 0.4],
      ],
      2,
      32,
    )
  } else if (kind === 'basket' || kind === 'bin') {
    turn(kind === 'basket' ? 'oak' : 'metal', 0, 0, 0, 1, 1, 1, bowl)
  } else if (kind === 'tank' || kind === 'boiler' || kind === 'pipe') {
    turn(
      'metal',
      0,
      0,
      0,
      1,
      1,
      1,
      kind === 'pipe'
        ? straight
        : [
            [0, 0.875],
            [0.043, 1],
            [0.946, 1],
            [1, 0.854],
          ],
      2,
      32,
    )
  } else if (kind === 'parasol') {
    turn('wood', 0, 0, 0, 0.035, 0.035, 0.867)
    turn(
      'fabric',
      0,
      0,
      0.814,
      1,
      1,
      0.186,
      [
        [0, 1],
        [0.58, 0.78],
        [1, 0.088],
      ],
      2,
      16,
    )
  } else if (kind === 'ramp') {
    // Surface rises along the local +Y axis.
    shape(
      'oak',
      0,
      0,
      0,
      loft([w, d, h], straight, high ? 32 : 16, 32, (x, y, z) => [
        x,
        y,
        z * (0.01 + 0.99 * (y / d + 0.5)),
      ]),
    )
  } else return false
  return true
}

export function fittings(item, z, owner, draw, detail) {
  const t = local(item, z, owner, draw, detail)
  const { kind, width, depth, height } = item
  if (!item.parts) {
    if (kind === 'sofa' || kind === 'armchair') return seating(t, kind === 'sofa')
    if (kind === 'sideTable' || kind === 'coffeeTable')
      return occasionalTable(t, kind === 'sideTable')
    if (kind === 'plant' || kind === 'planter') return houseplant(t)
    if (['chair', 'table', 'desk', 'bench', 'stool'].includes(kind)) return joinery(t, kind)
    if (['bed', 'singleBed', 'cot', 'bunk'].includes(kind)) return bedding(t, kind)
    if (['wardrobe', 'shelf', 'dresser'].includes(kind)) return storage(t, kind)
    if (['basin', 'bath', 'toilet', 'bidet', 'shower'].includes(kind)) return plumbing(t, kind)
    if (
      [
        'fridge',
        'oven',
        'hob',
        'dishwasher',
        'counter',
        'cabinet',
        'island',
        'sink',
        'washer',
        'dryer',
        'hood',
      ].includes(kind)
    )
      return kitchen(t, kind)
    if (['mirror', 'tv', 'monitor', 'picture'].includes(kind)) return display(t, kind)
    if (accessories(t, kind)) return
  }
  for (const [x, y, bottom, w, d, h, color] of item.parts ?? parts(kind)) {
    const role = kind === 'stairs' ? 'oak' : 'metal'
    t.box(
      item.parts ? color : role,
      (x + w / 2 - 0.5) * width,
      (y + d / 2 - 0.5) * depth,
      bottom * height,
      w * width,
      d * depth,
      h * height,
    )
  }
}
