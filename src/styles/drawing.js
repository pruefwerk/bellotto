// Projectors supply screen positions and semantic roles independently of the
// SVG treatment. A pen only sees projected shapes, never model or picking data.
import { finishes, textures, washTile, dryBrush, gradient, gridPaper } from './finishes.js'
const builtins = new Map(Object.entries(finishes))
export function resolveDrawing(style) {
  if (typeof style === 'string') return builtins.get(style)
  return defineStyle(style)
}
const clamp = (v) => Math.min(255, Math.max(0, Math.round(v)))
function rgb(color) {
  const n = parseInt(color.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}
function mix(a, b, t) {
  const c = rgb(b)
  return (
    '#' +
    rgb(a)
      .map((v, i) =>
        clamp(v * (1 - t) + c[i] * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
function light(color) {
  const [r, g, b] = rgb(color)
  return (r * 0.24 + g * 0.64 + b * 0.12) / 255
}
function fixtureRole(color) {
  const [r, g, b] = rgb(color)
  return g > r + 8 && g > b
    ? 'leaf'
    : r > b + 22
      ? 'wood'
      : b > r + 30
        ? 'fabric'
        : r > 220
          ? 'linen'
          : 'metal'
}
function floorRole(kind) {
  return ['bathroom', 'kitchen', 'wc', 'shower', 'openKitchen', 'accessibleBath'].includes(kind)
    ? 'tile'
    : kind === 'balcony'
      ? 'stone'
      : 'floor'
}
export function roomMaterial(kind) {
  return floorRole(kind)
}
// Legacy illustrated sections use symbol libraries. Map their presentation
// attributes at this boundary only. Text, reference IDs and groups are opaque.
function legacy(svg, map) {
  return svg.replace(/ (stroke|fill|stop-color)="(#[\da-fA-F]{6}|white|black)"/g, (_, attr, c) => {
    const source = c === 'white' ? '#ffffff' : c === 'black' ? '#000000' : c
    const role = attr === 'stroke' || light(source) < 0.38 ? 'ink' : fixtureRole(source)
    return ' ' + attr + '="' + map(role, source) + '"'
  })
}
export function drawing(profile, scope) {
  if (!profile) return null
  const { palette, outlines } = profile
  const { ink, paper } = palette
  const id = scope + '-' + profile.name + '-' + fingerprint(profile) + '-paint-'
  const mode = profile.base
  const { defs, fill, tree, detail } = brushes(profile, id)
  const wire = mode === 'wireframe',
    draft = mode === 'sketch',
    graphite = mode === 'graphite'
  const grid = mode === 'blueprint' || mode === 'technical'
  const paperGrid = grid
    ? '<rect width="100%" height="100%" pointer-events="none" fill="url(#' + id + 'grid)"/>'
    : ''
  const edgeTone =
    mode === 'watercolor'
      ? 0.53
      : mode === 'clay'
        ? 0.28
        : graphite
          ? 0.78
          : mode === 'minimal'
            ? 0.55
            : mode === 'night'
              ? 0.45
              : 1
  const lineStyle = draft
    ? ' stroke-dasharray="18 1.6 4 .8 10 1.2" stroke-linecap="round"'
    : edgeTone < 1
      ? ' stroke-opacity="' + edgeTone + '"'
      : ''
  const sparse = mode === 'minimal' || mode === 'clay' || wire
  const stroke = (role, width) => {
    const w =
      role === 'wall' || role === 'roof'
        ? 'exterior'
        : role === 'fixture' || role === 'detail'
          ? 'furniture'
          : 'interior'
    return +(width * outlines[w]).toFixed(3)
  }
  function face({
    points,
    path,
    role = 'wall',
    source,
    edge,
    width = 0.75,
    attrs = '',
    shade = false,
  }) {
    if (role === 'fixture') role = fixtureRole(source)
    if (role === 'wall' && edge === 'transparent') role = 'glass'
    const color =
      source === 'none' || (wire && role !== 'accent') ? 'none' : fill(role, source, shade)
    const border =
      wire && edge !== 'transparent'
        ? ink
        : edge === 'transparent' || edge === 'none' || edge === source
          ? 'none'
          : ink
    const sketch =
      points &&
      (draft || graphite) &&
      border !== 'none' &&
      role !== 'fixture' &&
      width > 0.48 &&
      Math.abs(points[0][0] - points[1][0]) > 13
        ? '<polyline points="' +
          points.concat([points[0]]).join(' ') +
          '" fill="none" transform="translate(.65 -.46)" stroke="' +
          ink +
          '" opacity=".36" stroke-width=".58" pointer-events="none"/>'
        : ''
    const shape = path
      ? '<path d="' + path + '" fill-rule="evenodd"'
      : '<polygon points="' + points.join(' ') + '"'
    return (
      shape +
      attrs +
      lineStyle +
      ' fill="' +
      color +
      '" stroke="' +
      border +
      '" stroke-width="' +
      stroke(
        ['wood', 'fabric', 'linen', 'metal', 'leaf'].includes(role) ? 'fixture' : role,
        width,
      ) +
      '" stroke-linejoin="round"/>' +
      sketch +
      (detail && points ? detail(role, points, source) : '')
    )
  }
  function line(points, width = 1, role = 'detail', attrs = '') {
    return (
      '<polyline points="' +
      points.join(' ') +
      '"' +
      attrs +
      (draft ? '' : lineStyle) +
      ' fill="none" stroke="' +
      (role === 'light' ? paper : ink) +
      '" stroke-width="' +
      stroke(role, width) +
      '" stroke-linecap="round"/>'
    )
  }
  function shade(points, strength = 0.16) {
    if (profile.shadows !== 'soft') return ''
    const shadow = mode === 'night' ? '#060d1d' : ink
    return (
      '<polygon points="' +
      points.join(' ') +
      '" fill="' +
      shadow +
      '" opacity="' +
      strength +
      '" pointer-events="none"/>'
    )
  }
  return {
    paper,
    ink,
    defs,
    face,
    line,
    tree,
    fill,
    shade,
    mode,
    sparse,
    paperGrid,
    legacy: (s) =>
      legacy(s, (role, c) => {
        if (mode === 'fresco') {
          if (role === 'ink') return ink
          const tone = light(c)
          const base = role === 'metal' && tone > 0.73 ? palette.wall : palette[role]
          return mix(base, tone > 0.7 ? paper : ink, Math.abs(tone - 0.7) * 2)
        }
        return role === 'ink' ? ink : mode === 'wireframe' ? 'none' : (palette[role] ?? paper)
      }),
  }
}
const inkStyle = {
  name: 'ink',
  palette: { ink: '#000000', paper: '#ffffff', metal: '#000000', accent: '#000000' },
  outlines: { exterior: 1.75, interior: 1.15, furniture: 0.88 },
  materials: {
    roof: 'crosshatch',
    shadow: 'hatch',
    glass: 'glint',
    wood: 'grain',
    leaf: 'stipple',
    stone: 'stipple',
    fabric: 'hatch',
    road: 'stipple',
    water: 'grain',
    accent: 'crosshatch',
  },
  shadows: 'hatched',
}
builtins.set('ink', inkStyle)

// The tile origin is fixed in page space. Crops, splits and repeated renders
// therefore agree at shared edges. A cached fragment can reuse the same paint.
const tiles = {
  ...textures,
  shingles: [
    16,
    10,
    'M0 0Q4 4 8 0Q12 4 16 0M-4 5Q0 9 4 5Q8 9 12 5Q16 9 20 5M0 0V6M8 0V6M4 5V10M12 5V10',
    0.8,
  ],
  meadow: [42, 28, 'M4 8l-1 -3m2 3l2 -2M32 17l-2 -3m3 3l1 -4M16 20h1m2 -1h1M27 6h1', 0.9],
  weave: [7, 7, 'M0 1H7M2 0V7', 0.38],
  hatch: [8, 8, 'M-2 2L2 -2M0 8L8 0M6 10L10 6', 0.72],
  crosshatch: [9, 9, 'M-2 2L2 -2M0 9L9 0M7 11L11 7M-2 7L2 11M0 0L9 9M7 -2L11 2', 0.64],
  grain: [38, 12, 'M-1 2Q5 1 11 3T26 3T39 2M0 8Q7 6 14 8T38 8M18 5q4 -3 8 0q-4 2 -8 0Z', 0.52],
  stipple: [11, 11, 'M2 3h.25M8 8h.25M5 6h.15', 1.25],
  glint: [17, 17, 'M-2 2L2 -2M0 17L17 0M15 19L19 15M2 18L18 2M-1 4L4 -1', 0.85],
  tile: [17, 17, 'M0 17V0H17', 0.9],
}
const fingerprints = new WeakMap()
function fingerprint(profile) {
  if (!fingerprints.has(profile)) {
    let n = 2166136261
    for (const c of JSON.stringify(profile)) n = Math.imul(n ^ c.charCodeAt(0), 16777619)
    fingerprints.set(profile, (n >>> 0).toString(36))
  }
  return fingerprints.get(profile)
}
function brushes(profile, id) {
  const { materials, shadows } = profile
  const palette = profile.palette
  const { ink, paper } = palette
  const mode = profile.base
  const soft = shadows === 'soft'
  const painted =
    soft &&
    (!mode || mode === 'storybook' || mode === 'fresco' || mode === 'watercolor' || mode === 'ink')
  const water = mode === 'watercolor'
  let definitions = painted ? wash(palette, id) : ''
  if (mode === 'blueprint' || mode === 'technical') definitions += gridPaper(id + 'grid', ink, 18)
  if (Object.values(materials).includes('wash')) definitions += dryBrush(id)
  const fills = {}
  for (const [role, pattern] of Object.entries(materials)) {
    if (pattern === 'solid' || (role === 'shadow' && shadows === 'none')) continue
    const key = id + role,
      base = palette[role] ?? paper
    if (pattern === 'wash' || pattern === 'lantern') {
      definitions +=
        pattern === 'wash'
          ? washTile(key, base, ink, paper)
          : gradient(key, mix(base, '#fffada', 0.86), base, mix(base, '#ca652c', 0.48))
      fills[role] = 'url(#' + key + ')'
      continue
    }
    const [w, h, d, width] = tiles[pattern]
    const pigment =
      mode && mode !== 'storybook' && mode !== 'ink'
        ? mix(base, ink, mode === 'graphite' ? 0.37 : mode === 'industrial' ? 0.54 : 0.32)
        : soft
          ? mix(base, role === 'glass' ? paper : ink, role === 'glass' ? 0.56 : 0.35)
          : base === ink
            ? paper
            : ink
    definitions +=
      '<pattern id="' +
      key +
      '" width="' +
      w +
      '" height="' +
      h +
      '" patternUnits="userSpaceOnUse"><rect width="' +
      w +
      '" height="' +
      h +
      '" fill="' +
      base +
      '"/><path d="' +
      d +
      '" stroke="' +
      pigment +
      '" stroke-linecap="round" fill="none" stroke-width="' +
      width +
      '"/></pattern>'
    fills[role] = 'url(#' + key + ')'
  }
  if (mode === 'clay' && soft) {
    for (const role of [
      'wall',
      'shadow',
      'wood',
      'fabric',
      'glass',
      'roof',
      'metal',
      'floor',
      'linen',
      'leaf',
    ]) {
      if (fills[role]) continue
      const c = palette[role],
        key = id + role
      definitions += gradient(key, mix(c, paper, 0.42), c, mix(c, ink, 0.23))
      fills[role] = 'url(#' + key + ')'
    }
  }
  function fill(role, source) {
    if (mode === 'wireframe') return role === 'accent' ? palette.accent : 'none'
    if (mode === 'industrial' && role === 'wood' && source === '#495f79') role = 'accent'
    if (role === 'shadow' && shadows === 'none') role = 'wall'
    if (painted && role === 'wall' && light(source) < 0.63) return mix(palette.wood, ink, 0.2)
    if (role === 'wall' && mode !== 'night' && light(source) < 0.74 && shadows !== 'none')
      role = 'shadow'
    if (
      mode &&
      mode !== 'storybook' &&
      mode !== 'ink' &&
      !fills[role] &&
      source &&
      source[0] === '#'
    ) {
      const base = palette[role] ?? paper
      if (['wood', 'fabric', 'metal', 'leaf', 'linen'].includes(role))
        return mix(base, mode === 'night' ? paper : ink, Math.max(0, 0.82 - light(source)) * 0.46)
    }
    if (painted && !fills[role]) {
      if (role === 'shadow' || role === 'wall')
        return 'url(#' + id + (role === 'shadow' ? 'shade' : 'sun') + ')'
      if (
        ['metal', 'fabric', 'wood', 'linen', 'leaf'].includes(role) &&
        source &&
        light(source) < 0.64
      )
        return mix(palette[role], ink, (0.72 - light(source)) * 0.83)
    }
    return fills[role] ?? palette[role] ?? paper
  }
  function tree(x, y, plan) {
    if (mode === 'minimal' || mode === 'clay') {
      return (
        '<g transform="translate(' +
        x +
        ' ' +
        y +
        ')">' +
        (plan ? '' : '<path d="M0 0V-25" stroke="' + ink + '" stroke-width="1.7"/>') +
        '<circle cy="' +
        (plan ? 0 : -27) +
        '" r="13" fill="' +
        fill('leaf') +
        '" stroke="' +
        ink +
        '" stroke-opacity=".28"/></g>'
      )
    }
    if (painted) return gardenTree(palette, id, x, y, plan)
    const canopy =
      '<path d="M-12 5Q-20 1 -13 -6Q-15 -13 -6 -13Q-1 -21 6 -13Q15 -15 13 -6Q21 0 12 6Q10 14 2 11Q-6 16 -12 5Z" fill="' +
      fill('leaf') +
      '" stroke="' +
      ink +
      '" stroke-width="1.25"/>'
    return (
      '<g transform="translate(' +
      x +
      ' ' +
      (plan ? y : y - 25) +
      ')">' +
      canopy +
      (plan
        ? ''
        : '<path d="M-1 25L0 -4M0 7L8 -2M0 3L-8 -3M2 25L0 10" stroke="' +
          ink +
          '" fill="none" stroke-width="1.65"/>') +
      '</g>'
    )
  }
  return {
    defs: definitions ? '<defs>' + definitions + '</defs>' : '',
    fill,
    tree,
    detail: painted && !water ? (role, points) => highlights(palette, role, points) : null,
  }
}

const story = {
  name: 'storybook',
  palette: {
    paper: '#fff9ea',
    ink: '#493733',
    wall: '#ffedc8',
    shadow: '#d5b195',
    roof: '#cb6240',
    ground: '#c9d98e',
    lawn: '#acc870',
    road: '#b7ab96',
    parking: '#d6c6a9',
    path: '#f1d599',
    leaf: '#628f47',
    water: '#74b6b0',
    glass: '#65959e',
    floor: '#edc58e',
    stone: '#ceab80',
    wood: '#ba774c',
    fabric: '#6d9998',
    linen: '#fff2d6',
    tile: '#bcd9cd',
    metal: '#496378',
    accent: '#e88045',
  },
  materials: {
    roof: 'shingles',
    floor: 'grain',
    wood: 'grain',
    tile: 'tile',
    glass: 'glint',
    ground: 'meadow',
    lawn: 'meadow',
    fabric: 'weave',
    water: 'grain',
    stone: 'stipple',
  },
  outlines: { exterior: 1.55, interior: 1.04, furniture: 1.1 },
  shadows: 'soft',
}
builtins.set('storybook', story)

// Reuse a single canopy symbol. Its seeded dabs are deterministic, including
// after camera changes and when exported from a server without a DOM.
function canopy(p) {
  let seed = 73
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  let marks = ''
  for (const [x, y, r, t] of [
    [5, 3, 11, 0.17],
    [-6, 2, 10, 0.23],
    [5, -7, 11, 0.35],
    [-8, -5, 9, 0.5],
    [-2, -12, 8, 0.67],
    [-11, -2, 5, 0.65],
  ]) {
    const c = mix(p.leaf, t < 0.3 ? p.ink : '#ffed83', t < 0.3 ? 0.5 - t : t - 0.15)
    marks += '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + c + '"/>'
    for (let i = 0; i < 18; i++) {
      const a = rnd() * Math.PI * 2,
        f = r * (0.68 + rnd() * 0.35)
      const cx = (x + Math.cos(a) * f).toFixed(2),
        cy = (y + Math.sin(a) * f).toFixed(2)
      marks +=
        '<circle cx="' +
        cx +
        '" cy="' +
        cy +
        '" r="' +
        (0.7 + rnd() * 1.7).toFixed(2) +
        '" fill="' +
        mix(c, '#fff497', rnd() * 0.32) +
        '"/>'
    }
  }
  return marks
}
function wash(p, id) {
  const gradient = (key, a, b) =>
    '<linearGradient id="' +
    id +
    key +
    '" x2=".28" y2="1"><stop stop-color="' +
    a +
    '"/><stop offset="1" stop-color="' +
    b +
    '"/></linearGradient>'
  return (
    gradient('sun', mix(p.wall, p.paper, 0.55), p.wall) +
    gradient('shade', p.shadow, mix(p.shadow, p.wall, 0.44)) +
    '<g id="' +
    id +
    'crown">' +
    canopy(p) +
    '</g>'
  )
}
function gardenTree(p, id, x, y, plan) {
  const origin = '<g transform="translate(' + x + ' ' + y + ')">'
  const shadow = '<ellipse cx="6" cy="1" rx="18" ry="5" fill="' + p.ink + '" opacity=".2"/>'
  const trunk =
    '<path d="M-3 0L-1 -13L-7 -26L0 -16L3 -31L2 -18L9 -23L2 -13L3 0Z" fill="' +
    p.wood +
    '" stroke="' +
    p.ink +
    '" stroke-width=".8"/>'
  return (
    origin +
    (plan ? '' : shadow + trunk) +
    '<use href="#' +
    id +
    'crown" transform="translate(0 ' +
    (plan ? 0 : -27) +
    ')"/></g>'
  )
}
function highlights(p, role, q) {
  if (role !== 'glass' || q.length !== 4) return ''
  const [a, b, c, d] = q
  if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 7) return ''
  const at = (u, v) =>
    a.map(
      (n, i) =>
        +(n * (1 - u) * (1 - v) + b[i] * u * (1 - v) + c[i] * u * v + d[i] * (1 - u) * v).toFixed(
          2,
        ),
    )
  return (
    '<path pointer-events="none" d="M' +
    at(0, 0.01) +
    'L' +
    at(0.9, 0.01) +
    ' ' +
    at(0.95, 0.94) +
    'Z" fill="' +
    p.paper +
    '" opacity=".24"/><path pointer-events="none" d="M' +
    at(0, 0) +
    'L' +
    at(0, 1) +
    ' ' +
    at(1, 1) +
    '" stroke="' +
    p.ink +
    '" stroke-width="1.25" fill="none" opacity=".8"/>'
  )
}

// Declarative definitions survive structuredClone and worker boundaries.
// The style name is an identifier, never a global registry key.
const validated = new WeakSet()
const paletteKeys = Object.keys(story.palette)
const fail = (field) => {
  throw Error('Invalid style ' + field)
}
function record(input, keys, field) {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input))
  )
    fail(field)
  for (const key of Reflect.ownKeys(input)) {
    const desc = Object.getOwnPropertyDescriptor(input, key)
    if (!keys.includes(key) || !desc.enumerable || !Object.hasOwn(desc, 'value')) fail(field)
  }
}
function section(values, keys, base, field, validate) {
  if (values === undefined) values = {}
  record(values, keys, field)
  const result = {}
  for (const key of keys) {
    if (Object.hasOwn(values, key)) {
      if (!validate(values[key])) fail(field + '.' + key)
      result[key] = values[key]
    } else if (Object.hasOwn(base, key)) result[key] = base[key]
  }
  return Object.freeze(result)
}
export function markerInk(fill) {
  return contrast(fill, '#ffffff') >= 4.5 ? 'white' : 'black'
}
function contrast(a, b) {
  const Y = (color) =>
    rgb(color).reduce((sum, n, i) => {
      const t = n / 255
      return (
        sum +
        [0.2126, 0.7152, 0.0722][i] * (t <= 0.04045 ? t / 12.92 : ((t + 0.055) / 1.055) ** 2.4)
      )
    }, 0)
  const x = Y(a),
    y = Y(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
export function defineStyle(input) {
  if (validated.has(input)) return input
  record(input, ['name', 'base', 'palette', 'outlines', 'materials', 'shadows'], 'definition')
  const { name, base = 'ink' } = input
  if (typeof name !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(name)) fail('name')
  if (!builtins.has(base)) fail('base')
  const origin = builtins.get(base)
  if (input.palette !== undefined) record(input.palette, paletteKeys, 'palette')
  const defaults =
    base === 'ink'
      ? Object.fromEntries(
          paletteKeys.map((k) => [
            k,
            origin.palette[k] ?? input.palette?.paper ?? origin.palette.paper,
          ]),
        )
      : origin.palette
  const palette = section(
    input.palette,
    paletteKeys,
    defaults,
    'palette',
    (v) => typeof v === 'string' && /^#[a-fA-F0-9]{6}$/.test(v),
  )
  if (contrast(palette.paper, palette.ink) < 4.5) fail('paper and ink contrast')
  const outlines = section(
    input.outlines,
    ['exterior', 'interior', 'furniture'],
    origin.outlines,
    'outlines',
    (v) => Number.isFinite(v) && v >= 0.1 && v <= 5,
  )
  const materials = section(
    input.materials,
    paletteKeys.slice(2),
    origin.materials,
    'materials',
    (v) =>
      typeof v === 'string' &&
      (['solid', 'wash', 'lantern'].includes(v) || Object.hasOwn(tiles, v)),
  )
  const shadows = input.shadows === undefined ? origin.shadows : input.shadows
  if (!['none', 'hatched', 'soft'].includes(shadows)) fail('shadows')
  const profile = Object.freeze({ name, base, palette, outlines, materials, shadows })
  validated.add(profile)
  return profile
}

// A small, immutable descriptor for menus and matching page backgrounds.
export function styleInfo(style) {
  const profile = resolveDrawing(style)
  if (!profile) throw Error('Unknown drawing style')
  const {
    name,
    palette: { paper, ink, roof, leaf },
  } = profile
  return Object.freeze({ name, paper, ink, roof: roof ?? ink, leaf: leaf ?? paper })
}
