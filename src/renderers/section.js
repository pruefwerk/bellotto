import {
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
} from './symbols.js'
import { escape } from '../engine/model.js'
const line = (d) => path(d, 'none', '#607793', 1.6)
const block = (x, y, w, h, f = '#c7d4e0') => rect(x, y, w, h, f, 1, 'stroke="#7f93aa"')
export const items = {
  sofa: [71, use('sofa', 0, 0)],
  plant: [28, use('plant', 14, 0)],
  light: [18, use('light', 9, 0)],
  dining: [75, use('dining', 0, 0)],
  cabinet: [56, use('cabinet', 0, 0)],
  bed: [
    80,
    line('M2 0V-31M78 0V-19') +
      block(2, -19, 76, 11, '#ebf3fc') +
      block(5, -25, 19, 6, '#fff') +
      block(29, -22, 46, 13, '#adcadc'),
  ],
  desk: [
    50,
    line('M3 0V-26H47V0M25-27V-38') +
      block(0, -29, 50, 4) +
      block(12, -48, 26, 16, '#597794') +
      rect(15, -45, 20, 10, '#c9e6ef'),
  ],
  board: [
    58,
    block(0, -64, 58, 32, '#587a7a') + path('M6-56h31m-31 6h44m-44 6h19', 'none', '#deeee8', 1.4),
  ],
  shelf: [
    48,
    block(0, -60, 48, 60) +
      times(3, (i) =>
        group(
          3,
          -56 + i * 19,
          times(7, (j) =>
            rect(j * 6, 0, 5, 15 - (j % 3) * 2, ['#7d92ac', '#e9d4bb', '#97b4ab'][j % 3]),
          ) + line('M0 16H42'),
        ),
      ),
  ],
  monitor: [
    27,
    line('M14-41V-4M2-3H26') +
      block(0, -57, 27, 19, '#38576c') +
      path('M3-47h6l3-6 4 11 3-5h5', 'none', '#92f0da', 1.6),
  ],
  crate: [38, block(0, -33, 38, 33, '#d7c5a6') + line('M2-31L36-2M2-2L36-31')],
  machine: [
    78,
    block(0, -48, 78, 48, 'url(#metal)') +
      block(6, -41, 42, 29, '#66829b') +
      block(55, -41, 16, 11, '#40586a') +
      line('M13-12V-26H40V-12M56-23h14M56-17h14') +
      rect(56, -10, 6, 5, '#c8796f'),
  ],
  bath: [72, block(0, -23, 72, 22, '#f9fcff') + line('M8-22V-37H16V-33')],
  basin: [37, block(4, -27, 29, 27) + block(0, -31, 37, 6, 'white') + line('M12-32V-41H20V-37')],
}
function roomInterior(r, w, i, furnished) {
  if (!furnished) return use('window', w / 2 - 20, 13)
  if (!r.custom && ['living', 'dining'].includes(r.kind))
    return interior(w, 82, r.kind === 'living' ? (i % 2) * 2 : 1)
  const gap = 9,
    total = r.items.reduce((a, k) => a + items[k][0] + gap, 0) - gap
  const scale = Math.min(1, (w - 8) / Math.max(1, total))
  let x = 0
  return (
    use('window', w * 0.52 - 20, 11) +
    group(
      (w - total * scale) / 2,
      78,
      r.items
        .map((k) => {
          const [width, body] = items[k],
            obj = group(x, 0, body)
          x += width + gap
          return obj
        })
        .join(''),
      scale,
    )
  )
}
export function cap(b, x, y, w) {
  const panel =
    block(0, 0, 174, 31, '#365a82') +
    times(12, (i) => path('M' + i * 14.5 + ' 0v31', 'none', '#a0c4dd', 1)) +
    path('M0 15H174', 'none', '#a0c4dd')
  let roof
  const profile = b.profile ?? b.roof
  if (['halfHip', 'mansard', 'shed', 'butterfly', 'sawtooth'].includes(profile)) {
    const rise = Math.min(96, Math.round(149 * Math.tan((b.inclination * Math.PI) / 180)))
    const points = {
      halfHip: [
        [0, 0.32],
        [0.5, 1],
        [1, 0.32],
      ],
      mansard: [
        [0, 0],
        [0.15, 0.85],
        [0.5, 1],
        [0.85, 0.85],
        [1, 0],
      ],
      shed: [
        [0, 1],
        [1, 0],
      ],
      butterfly: [
        [0, 1],
        [0.5, 0.1],
        [1, 1],
      ],
      sawtooth: [
        [0, 0],
        [0.24, 1],
        [0.333, 0],
        [0.57, 1],
        [0.666, 0],
        [0.9, 1],
        [1, 0],
      ],
    }[profile]
    const q = ([u, v], shift = 0) => [x + w * u + shift * 42, y - rise * v - shift * 19]
    let body = path(
      'M' + [q([0, 0]), ...points.map((p) => q(p)), q([1, 0])].join(' ') + 'Z',
      '#d4e0ea',
      '#879caf',
    )
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        z = points[i]
      body += path(
        'M' + [q(a), q(a, 1), q(z, 1), q(z)].join(' ') + 'Z',
        'url(#roof)',
        '#344965',
        1.8,
      )
      if (i === 1 && b.equipment.includes('solar')) {
        const mix = (t) => a.map((v, k) => v * (1 - t) + z[k] * t)
        for (let j = 0; j < 6; j++) {
          const l = mix(0.1 + j * 0.12),
            r = mix(0.215 + j * 0.12)
          body += path(
            'M' + [q(l, 0.1), q(l, 0.89), q(r, 0.89), q(r, 0.1)].join(' ') + 'Z',
            '#234569',
            '#a0c4dd',
            0.6,
          )
        }
      }
    }
    return body + rect(x, y - 4, w, 6, '#465871')
  }
  if (b.roof === 'pitched') roof = roofline(x, y, w)
  else if (b.roof === 'gabled')
    roof = group(
      x,
      y,
      path('M-16 0L369-94 754 0Z', '#e5ebf0') +
        path('M369-94L421-117 806-23 754 0Z', 'url(#roof)') +
        path('M-16 0L369-94 754 0', 'none', '#43566e', 7) +
        rect(342, -57, 54, 30, 'url(#vent)') +
        rect(-12, -4, w + 24, 8, '#465871'),
    )
  else
    roof = group(
      x,
      y,
      path('M-9-5L43-28H800L748-5Z', '#b0bfd0') +
        rect(-9, -5, 757, 9, '#51647e') +
        (b.roof === 'terrace'
          ? line('M430-7V-41H742V-7') +
            times(12, (i) => line('M' + (437 + i * 26) + '-41v34')) +
            use('plant', 500, -7, 0.88) +
            use('dining', 566, -7) +
            use('plant', 702, -7)
          : ''),
    )
  if (b.equipment.includes('solar')) {
    const transform =
      b.roof === 'gabled'
        ? 'matrix(1.22 .298 -1 .49 635 31)'
        : b.roof === 'pitched'
          ? 'translate(424 80) scale(.74 .91) skewX(-23)'
          : 'translate(253 90) skewX(-24)'
    roof += '<g transform="' + transform + '">' + panel + '</g>'
  }
  if (profile === 'green')
    roof +=
      rect(x + 14, y - 12, w - 28, 8, '#75a382') +
      use('plant', x + 480, y - 12, 0.68) +
      use('plant', x + 610, y - 12, 0.76)
  return roof
}
export function plantRoom(width, height, roof, equipment, style) {
  const edge = '#8596a7'
  const line = (d, stroke, width = 1) => path(d, 'none', stroke, width)
  const floor = height - 4
  const hvac = (x, y, scale) => {
    const unit = use('hvac', x, y, scale)
    return style === 'siteframe' ? `<g filter="url(#section-furniture)">${unit}</g>` : unit
  }
  const cabinet = (x, y, w, h) =>
    rect(x, y, w, h, 'url(#metal)', 2, 'stroke="' + edge + '"') +
    line(`M${x + 3} ${y + 3}h${w - 6}`, '#e4ebf2') +
    line(`M${x + 7} ${y + h * 0.55}h7`, '#778da2', 2)
  if (roof) {
    let drawing = ''
    if (equipment.includes('ventilation')) {
      drawing +=
        times(3, (i) => {
          const duct = `M${width - 58 - i * 8} ${floor}V${13 + i * 5}H${366 + i * 15}V40`
          return line(duct, '#8398ac', 3.2) + line(duct, '#cbd8e3', 1.15)
        }) +
        rect(238, 42, 74, floor - 42, '#c2cfdb', 2, 'stroke="' + edge + '"') +
        times(7, (i) => line(`M246 ${48 + i * 3.7}h58`, '#879bae')) +
        cabinet(width - 43, 24, 21, floor - 24)
    }
    if (equipment.includes('heatPump'))
      drawing += hvac(349, floor - 34, 0.87) + hvac(432, floor - 34, 0.87)
    return drawing
  }
  if (!equipment.includes('tanks')) return ''
  return (
    times(3, (i) => {
      const pipe = `M4 ${floor - 8 - i * 5}H${148 - i * 5}V${25 - i * 5}H${width - 26 - i * 6}V${floor}`
      return line(pipe, '#8197ac', 3.2) + line(pipe, '#d7e1ec', 1.2)
    }) +
    line(`M72 ${floor - 17}v-14m-7 0h14`, '#879aaf', 3) +
    rect(67, floor - 23, 10, 20, '#a0b0c1', 1) +
    cabinet(193, floor - 45, 54, 45) +
    cabinet(251, floor - 41, 43, 41) +
    hvac(307, floor - 31, 0.75) +
    times(3, (i) =>
      group(
        width - 234 + i * 56,
        floor,
        line('M24-38v-16', '#657e8e', 2) +
          rect(0, -47, 47, 43, 'url(#metal)', 9, 'stroke="#8296a3"') +
          line('M1-17h45M7-5v5m32-5v5', '#758b9a', 1.4) +
          '<circle cx="23" cy="-35" r="4" fill="#f1f4f3" stroke="#8296a3"/>',
      ),
    )
  )
}

export function section(b, opts) {
  const x = 144,
    w = 738,
    y = 126,
    h = 82,
    n = b.floors.length + 1,
    g = y + n * h,
    depth = b.basement ? h : 0
  let body = defs() + facade(x, y, w, h, n) + ground(x, g, w, 1060, depth)
  const floors = [null, ...b.floors.slice().reverse(), ...(b.basement ? [null] : [])]
  floors.forEach((f, i) => {
    const top = y + i * h
    const name = f ? f.name : i ? 'Basement' : 'Roof'
    body +=
      line('M107 ' + (top + 39) + 'H140') +
      '<text x="99" y="' +
      (top + 46) +
      '" text-anchor="end" fill="#50637c" font-size="16">' +
      escape(name.slice(0, 10)) +
      '</text>'
    const rooms = f ? f.rooms : [null],
      span = 633 / rooms.length
    rooms.forEach((r, j) => {
      let inside = ''
      if (r) inside = roomInterior(r, span - 3, i + j, opts.furnished)
      else if (i && b.equipment.includes('tanks')) inside = mechanical(630, 82, false)
      else if (!i) {
        if (b.equipment.includes('ventilation')) inside = mechanical(630, 82, true)
        if (b.equipment.includes('heatPump'))
          inside += use('hvac', 70, 34) + line('M153 60H183V78M153 66H176V78')
      }
      body +=
        '<g' +
        (r ? ' data-room="' + r.id + '"><title>' + escape(r.name) + '</title>' : '>') +
        group(
          x + 4 + j * span,
          top,
          rect(0, 0, span - 3, 78, 'url(#room)') +
            inside +
            rect(0, 0, span - 3, 78, 'none', 0, 'stroke="#75859b"'),
        ) +
        '</g>'
    })
    body += group(x + w - 99, top, stairs(100, 82, i), 0.95) + rect(x, top + 77, w, 6, 'url(#slab)')
  })
  for (const u of [x, x + w - 103, x + w - 5]) body += rect(u, y, 5, h * floors.length, '#748194')
  return [1060, g + depth + 42, body + cap(b, x, y, w)]
}
export function component(name) {
  const [width, shape] = items[name]
  return [width + 16, 82, defs() + group(8, 73, shape)]
}
