// Orthographic kit. Furniture uses a floor baseline at y=0. All dimensions
// are in section drawing units. Only internal constants supply raw attributes.
const blue = '#344f62',
  pine = '#42857a',
  oak = '#c18755',
  porcelain = '#f6faf8'
const times = (count, draw) => Array.from({ length: count }, (_, index) => draw(index)).join('')
function path(d, fill = 'none', stroke = 'none', thickness = 1) {
  return `<path fill="${fill}" stroke="${stroke}" stroke-width="${thickness}" stroke-linejoin="round" stroke-linecap="round" d="${d}"/>`
}
function rect(x, y, width, height, fill, radius = 0, extra = '') {
  return `<rect fill="${fill}" x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}"${extra ? ' ' + extra : ''}/>`
}
function group(x, y, content, k = 1) {
  return `<g transform="translate(${x} ${y}) scale(${k})">${content}</g>`
}
function use(id, x, y, k = 1) {
  return group(x, y, `<use href="#${id}"/>`, k)
}
const draw = (d, width = 1, color = blue) => path(d, 'none', color, width)
const disk = (cx, cy, r, fill) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`
const legs = (x, y, n) => draw(`M${x} ${y}V0m${n} ${y}V0`, 2)
export function furnishings() {
  const chair = rect(0, -29, 4, 19, oak, 2) + rect(0, -17, 16, 4, oak, 2) + legs(2, -13, 12)
  const leaf = (x, y, a) =>
    `<ellipse cx="${x}" cy="${y}" rx="4" ry="10" transform="rotate(${a} ${x} ${y})" fill="${a > 0 ? pine : '#81ac76'}"/>`
  return {
    sofa:
      legs(8, -8, 55) +
      rect(4, -32, 63, 26, pine, 8) +
      times(3, (i) => rect(7 + 19 * i, -29, 18, 14, '#89b7aa', 4)) +
      rect(2, -16, 67, 9, '#73a495', 3) +
      times(2, (i) => rect(i * 61, -21, 10, 15, pine, 4)) +
      path('M12 -15L9 -25L21 -27L23 -15Z', '#efb569'),
    plant:
      draw('M0 -7L2 -42M0 -15L-9 -29M1 -22L11 -33') +
      leaf(2, -39, 8) +
      leaf(-7, -28, -39) +
      leaf(7, -26, 45) +
      leaf(-4, -18, -55) +
      path('M-10 -14H10L7 0H-7Z', '#c37550') +
      rect(-11, -15, 22, 4, '#e1ab82', 1),
    light:
      draw('M-7 -1H7M0 -1V-50', 2) +
      disk(0, -44, 4, '#f3bf59') +
      path('M-6 -58H6L10 -44H-10Z', '#f2d9a8', oak),
    dining:
      chair +
      group(75, 0, '<g transform="scale(-1 1)">' + chair + '</g>') +
      legs(19, -26, 37) +
      rect(11, -29, 53, 4, oak, 2) +
      path('M33 -29Q30 -37 35 -38L35 -42H40V-38Q45 -35 42 -29Z', pine),
    cabinet:
      legs(5, -9, 45) +
      rect(0, -48, 56, 41, '#ad754e', 2) +
      times(
        2,
        (i) => rect(2 + 27 * i, -46, 25, 37, '#e7bd8c', 1) + disk(23 + i * 10, -28, 1.4, blue),
      ),
    window:
      rect(0, 0, 42, 45, blue, 1) +
      rect(2, 2, 38, 41, '#c7e4eb') +
      path('M2 32L18 17L26 26L40 11V43H2Z', '#a0c6ce') +
      draw('M21 0V44M1 13H41', 2) +
      rect(-3, 44, 48, 3, porcelain),
    hvac:
      rect(0, 0, 83, 39, '#d7e3e5', 4, 'stroke="' + blue + '"') +
      disk(22, 19, 16, blue) +
      times(
        8,
        (i) =>
          `<g transform="rotate(${i * 45} 22 19)">${path('M21 19L16 9Q24 1 24 16Z', '#aec6cc')}</g>`,
      ) +
      disk(22, 19, 4, porcelain) +
      times(6, (i) => rect(45, 8 + 4 * i, 31, 2, blue)) +
      rect(68, 32, 8, 2, pine),
  }
}
function defs() {
  const gradients = {
    room: ['#e4edf0', '#fffaf1'],
    roof: ['#637e90', '#314659'],
    metal: ['#a4bac4', '#f0f3f2', '#8aa0ad'],
    slab: ['#95aab5', '#536d7d'],
  }
  const ramps = Object.entries(gradients)
    .map(
      ([id, p]) =>
        `<linearGradient id="${id}" x2="${id === 'metal' ? 1 : 0}" y2="${id === 'metal' ? 0 : 1}">${p.map((c, i) => `<stop offset="${i / (p.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`,
    )
    .join('')
  const vent =
    '<pattern id="vent" width="6" height="4" patternUnits="userSpaceOnUse">' +
    rect(0, 0, 6, 4, blue) +
    rect(0, 0, 6, 1, '#aac4c5') +
    '</pattern>'
  return (
    '<defs>' +
    ramps +
    vent +
    Object.entries(furnishings())
      .map(([k, v]) => `<g id="${k}">${v}</g>`)
      .join('') +
    '</defs>'
  )
}
function interior(w, h, index) {
  const wide = w > 147,
    scale = Math.min(1, (w - 5) / (wide ? 143 : 81))
  return (
    use('window', (w - 42) / 2, 10) +
    group(
      w / 2,
      h - 5,
      use(index === 1 ? 'dining' : 'sofa', -36, 0) +
        (wide ? use('plant', -56, 0) + use('light', 55, 0) : ''),
      scale,
    )
  )
}
function tree(x, y, k) {
  const canopy =
    disk(-18, -69, 29, '#548c70') +
    disk(14, -78, 33, '#659b75') +
    disk(-6, -99, 28, '#89b77b') +
    disk(-24, -85, 17, '#9cc883')
  return group(
    x,
    y,
    canopy +
      draw('M0 0L-3 -86M-2 -51L-22 -73M-2 -61L19 -82', 4, '#645549') +
      draw('M-33 -81l5 4 3 -6M10 -96l5 3 2 -6', 2, '#deebb6'),
    k,
  )
}
function stairs(w, h, level) {
  const steps = times(12, (i) => rect(5 + 7 * i, h - 8 - 5 * i, 8, 4, blue))
  const flight = steps + draw('M6 57L87 1M9 55V73M44 31V49M86 2V18', 2, oak)
  return (
    rect(0, 0, w, h, '#e2edf0') +
    (level % 2 ? `<g transform="translate(${w} 0) scale(-1 1)">${flight}</g>` : flight)
  )
}
function mechanical(w, h, air) {
  if (air)
    return (
      draw(`M210 50H260V18H${w - 30}`, 7, '#92a9b5') +
      times(3, (i) => use('hvac', 265 + 116 * i, 32))
    )
  return times(4, (i) =>
    group(
      78 + i * 134,
      h - 6,
      legs(13, -9, 43) +
        rect(0, -60, 69, 55, 'url(#metal)', 15, 'stroke="' + blue + '"') +
        rect(1, -39, 67, 10, pine) +
        draw('M34 -60V-69H105V-54', 3),
    ),
  )
}
function roofline(x, y, w) {
  const half = w / 2
  return group(
    x,
    y,
    path(`M-12 0L${half} -100L${w + 12} 0Z`, 'url(#roof)', blue, 4) +
      times(11, (i) => {
        const t = 24 + i * 30
        return draw(`M${half - t} ${-98 + t / 3.82}H${half + t}`, 1, '#8ba3ad')
      }) +
      path(`M14 0L${half} -76L${w - 14} 0Z`, '#e5e9e6') +
      disk(half - 107, -22, 14, blue) +
      disk(half - 107, -22, 11, '#c1dfe7') +
      group(half - 107, -22, draw('M-12 0H12M0 -12V12', 2)) +
      rect(-14, -4, w + 28, 7, blue),
  )
}
function facade(x, y, w, h, n) {
  return group(
    x + w,
    y,
    path(`M0 0L36 -19v${n * h}L0 ${n * h}Z`, '#a4b9bf', blue) +
      times(n, (i) =>
        group(0, i * h, draw('M0 0L36 -19') + path('M8 16L27 6V48L8 58Z', '#c6e1e6', blue)),
      ),
  )
}
function ground(x, y, w, total, depth) {
  return (
    rect(x - 50, y, w + 134, depth + 21, '#dfd9c9') +
    rect(x - 50, y, w + 134, 4, pine) +
    tree(x + w + 91, y, 0.92) +
    tree(total - 36, y, 0.54)
  )
}
export {
  defs,
  interior,
  stairs,
  mechanical,
  roofline,
  tree,
  facade,
  ground,
  rect,
  path,
  group,
  use,
  times,
}
