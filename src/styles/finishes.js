// Fixed material roles distinguish illuminated surfaces from shadows, furniture
// and ground. Palettes are data so they can be copied to workers without a DOM.
export const finishes = {}
function add(name, colors, materials = {}, widths = [1.25, 1, 0.8], shadows = 'none') {
  const [
    paper,
    ink,
    wall,
    shadow,
    roof,
    glass,
    floor,
    wood,
    fabric,
    leaf,
    metal,
    accent,
    ground,
    stone,
    tile,
    linen,
  ] = colors.split(' ').map((s) => '#' + s)
  const palette = {
    paper,
    ink,
    wall,
    shadow,
    roof,
    glass,
    ground,
    lawn: leaf,
    road: stone,
    parking: stone,
    path: floor,
    leaf,
    water: glass,
    floor,
    stone,
    wood,
    fabric,
    linen,
    tile,
    metal,
    accent,
  }
  const [exterior, interior, furniture] = widths
  finishes[name] = {
    name,
    base: name,
    palette,
    materials,
    outlines: { exterior, interior, furniture },
    shadows,
  }
}
add(
  'technical',
  'fbfcfe 1a3854 f4f8fc ccdae6 718ba0 9cccd6 f5f8fa b5c6cf 82abbd 78b9a2 345a74 d07827 edf3f5 dce6ef dfedf5 ffffff',
  { roof: 'seam', glass: 'glint', shadow: 'hatch', tile: 'tile' },
  [1.65, 1.1, 0.88],
  'hatched',
)
add(
  'blueprint',
  '0d305b c6edff 154072 0e2e58 275789 2d6596 164676 245382 2d6394 316998 173961 fff3ac 133d6c 1b4372 255480 386b99',
  { roof: 'seam', shadow: 'hatch', glass: 'glint', tile: 'tile' },
  [1.48, 1.06, 0.87],
  'hatched',
)
add(
  'graphite',
  'f7f6f1 363738 f5f4ed c0bfb8 888883 c1c4c4 e8e6e0 b5b3ad 979b9d 92988e 636666 b4b3ad eaeae2 c8c7c1 d4d5d3 f8f7f2',
  {
    roof: 'pencil',
    wall: 'pencil',
    shadow: 'pencil',
    glass: 'glint',
    wood: 'grain',
    floor: 'pencil',
    leaf: 'pencil',
    fabric: 'pencil',
    ground: 'pencil',
  },
  [1.52, 1.12, 0.93],
  'hatched',
)
add(
  'minimal',
  'ffffff 384644 f4f5f2 dfe5e1 93aaa7 a5c9ca f9f9f8 d7d9d4 a7c5c4 a6bab1 7c9591 fc884e f0f3f2 e8eeea edf2ef ffffff',
  {},
  [0.83, 0.57, 0.45],
)
add(
  'clay',
  'faf5ee 614739 f5dfc9 cf9e7f cb9272 b68065 ebcdb5 d89b7a e4ad90 c49373 bc886a 97543e ead7c6 deb398 d7b498 ffe7cc',
  {},
  [0.66, 0.47, 0.4],
  'soft',
)
add(
  'fresco',
  'fff3df 50311e ffe4bb d9af86 d66831 466c7a e2a461 ad5f29 c85a2c 777c32 334861 9c4725 c7b767 c9a783 e1bf90 fff7e3',
  {
    roof: 'shingles',
    wall: 'wash',
    shadow: 'wash',
    floor: 'grain',
    wood: 'grain',
    leaf: 'stipple',
    glass: 'glint',
    lawn: 'meadow',
    stone: 'wash',
    tile: 'tile',
  },
  [1.12, 0.94, 0.8],
  'soft',
)
add(
  'watercolor',
  'fffdf4 4c5050 f8e9be ddbca4 c97259 88bec9 f3d7ab c99767 81aca9 80a76f 58768d c24f30 dce5b5 d2c5ad c6ded0 fbf0d8',
  {
    wall: 'wash',
    shadow: 'wash',
    roof: 'wash',
    wood: 'wash',
    leaf: 'wash',
    floor: 'wash',
    glass: 'wash',
    fabric: 'wash',
    ground: 'wash',
    lawn: 'wash',
    water: 'wash',
    tile: 'wash',
  },
  [1.28, 0.96, 0.78],
  'soft',
)
add(
  'night',
  '101c35 a9c5e1 364d6c 21324d 273d5d ffca70 3b4860 936447 58698f 275960 233753 f59351 182e44 293c55 45556a d4b795',
  { roof: 'seam', glass: 'lantern', tile: 'tile', metal: 'seam' },
  [0.9, 0.76, 0.58],
  'soft',
)
add(
  'industrial',
  'eff1ee 222f37 cfd8d9 8fa1a6 495d66 7fabb9 c5cdca c7955c 748e95 81998a 374b54 f9ac31 e0e4df 9ba8a9 b4c0bf f3f2e9',
  {
    roof: 'seam',
    wall: 'sheet',
    shadow: 'sheet',
    metal: 'sheet',
    floor: 'joint',
    tile: 'joint',
    glass: 'glint',
    road: 'joint',
    accent: 'stripe',
  },
  [1.8, 1.3, 1],
  'hatched',
)
add(
  'sandstone',
  'fffaf2 674632 f6dfbb d6b284 b16d48 8fb5bd f4dabc cf9464 d29266 a0ad77 7c5743 b6492f efe1c6 d3be9c f0dfc8 fdf4e5',
  { wall: 'block', shadow: 'block', roof: 'shingles', wood: 'grain', stone: 'block', tile: 'tile' },
  [1.1, 0.8, 0.67],
  'soft',
)
add(
  'sketch',
  'fffaf0 684932 faf2df e8d6ba ddb694 cadbd5 f7ecd2 dab499 b0c4bd b1c594 907e6d b75537 f3ead3 e7d3b6 eed9bb fff9e7',
  { shadow: 'pencil', roof: 'hatch', wood: 'grain', glass: 'glint' },
  [1.7, 1.15, 0.85],
  'hatched',
)
add(
  'wireframe',
  'f9fcff 25455f ffffff e4eef7 ecf5fc eefaff ffffff ffffff ffffff ebf6f9 e2ebf5 ef8137 ffffff ffffff ffffff ffffff',
  {},
  [1.06, 0.75, 0.66],
)
add(
  'siteframe',
  'ffffff 425970 e6ecf3 aabed2 758da7 b0c9df f1e9dd c8a47a 89afd1 8ab694 53697d b47f57 eaf0e8 c2ccd5 dfedf3 fcfcfb',
)

// Reusable vector tiles. Adjacent polygons share paper coordinates and a
// common grain instead of starting a new texture on each clipped face.
export const textures = {
  seam: [8, 8, 'M1 0V8M2 0V8', 0.52],
  sheet: [14, 8, 'M0 0H14M2 2h.5M11 6h.5', 0.84],
  joint: [35, 35, 'M0 35V0H35M2 3h1M32 32h1', 0.98],
  block: [30, 14, 'M0 0H30M0 7H30M2 0V7M17 7V14', 0.75],
  stripe: [10, 10, 'M-2 2L2 -2M0 10L10 0M8 12L12 8', 4.4],
  pencil: [
    23,
    23,
    'M-3 4L5 -3M-2 8L9 -2M-1 14L16 -2M-2 17L19 -2M-1 22L24 -1M3 24L24 4M8 24L25 8M15 24L24 14M19 24L24 19M1 11L11 1M9 18L16 11M5 22L16 12',
    0.54,
  ],
}
export function washTile(id, color, dark, paper) {
  // Irregular overlapping pigment strokes. Reuse the marks across materials.
  // The washes fade at the tile boundaries so no straight seams appear.
  const pool = id + '-pool'
  return (
    '<radialGradient id="' +
    pool +
    '" r=".5"><stop stop-color="' +
    dark +
    '" stop-opacity=".16"/><stop offset="1" stop-color="' +
    dark +
    '" stop-opacity="0"/></radialGradient>' +
    '<pattern id="' +
    id +
    '" width="147" height="103" patternUnits="userSpaceOnUse"><rect width="147" height="103" fill="' +
    color +
    '"/>' +
    '<ellipse cx="46" cy="72" rx="45" ry="29" fill="url(#' +
    pool +
    ')"/>' +
    '<ellipse cx="87" cy="27" rx="60" ry="27" fill="url(#' +
    pool +
    ')"/>' +
    '<use href="#' +
    id.slice(0, id.lastIndexOf('-') + 1) +
    'dry" fill="' +
    paper +
    '" stroke="' +
    dark +
    '"/></pattern>'
  )
}
export function dryBrush(id) {
  let seed = 381,
    body = ''
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 32; i++) {
    const x = 2 + Math.floor(rnd() * 92),
      y = 8 + Math.floor(rnd() * 88),
      n = 10 + Math.floor(rnd() * 40)
    body +=
      '<path d="M' +
      x +
      ' ' +
      y +
      'q' +
      n / 2 +
      ' -4 ' +
      n +
      ' -4l-6 2 3 1 -11 1 -1 1Z" stroke="none" opacity="' +
      (0.05 + rnd() * 0.16).toFixed(2) +
      '"/>'
  }
  let dots = ''
  for (let i = 0; i < 130; i++)
    dots += 'M' + (1 + rnd() * 144).toFixed(1) + ' ' + (1 + rnd() * 100).toFixed(1) + 'h.15'
  return (
    '<g id="' +
    id +
    'dry">' +
    body +
    '<path d="' +
    dots +
    '" stroke-linecap="round" stroke-width="1" opacity=".19"/></g>'
  )
}
export function gradient(id, a, b, c) {
  return (
    '<linearGradient id="' +
    id +
    '" x2=".28" y2="1"><stop stop-color="' +
    a +
    '"/><stop offset=".58" stop-color="' +
    b +
    '"/><stop offset="1" stop-color="' +
    c +
    '"/></linearGradient>'
  )
}
export function gridPaper(id, ink, step) {
  return (
    '<pattern id="' +
    id +
    '" patternUnits="userSpaceOnUse" width="' +
    step +
    '" height="' +
    step +
    '"><path d="M0 ' +
    step +
    'V0H' +
    step +
    '" stroke="' +
    ink +
    '" fill="none" stroke-width=".92" opacity=".25"/></pattern>'
  )
}
