import { escape } from '../engine/model.js'
const ink3 = '#8195aa',
  white3 = '#f8fbff',
  wood3 = '#d5b997',
  blue3 = '#7197be'
const shade = (color, k) =>
  '#' +
  color
    .slice(1)
    .match(/../g)
    .map((c) =>
      Math.round(parseInt(c, 16) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
export function iso(b, opts) {
  const exploded = opts.view === 'exploded',
    cut = opts.cutaway
  const f = b.floors.find((f) => f.id === opts.floor)
  if (!exploded && !f) throw Error('Unknown floor')
  const W = 450,
    D = 264
  const p = ([x, y, z]) =>
    [((x - y) * Math.sqrt(3)) / 2, (x + y) / 2 - z].map((v) => +v.toFixed(2)).join(',')
  let body = ''
  const face = (pts, c, stroke = ink3, width = 0.8) => {
    body +=
      '<polygon points="' +
      pts.map(p).join(' ') +
      '" fill="' +
      c +
      '" stroke="' +
      stroke +
      '" stroke-linejoin="round" stroke-width="' +
      width +
      '"/>'
  }
  const edge = (a, b, c = ink3, s = 1) => {
    body +=
      '<polyline points="' +
      p(a) +
      ' ' +
      p(b) +
      '" stroke="' +
      c +
      '" stroke-width="' +
      s +
      '" fill="none"/>'
  }
  function box(x, y, z, w, d, h, c) {
    const l = [x, y + d, z + h],
      r = [x + w, y, z + h],
      q = [x + w, y + d, z + h],
      v = [x + w, y + d, z]
    face([r, q, v, [x + w, y, z]], shade(c, 0.78))
    face([l, q, v, [x, y + d, z]], shade(c, 0.9))
    face([[x, y, z + h], r, q, l], c)
  }
  function object(k, x, y, s) {
    const part = (u, v, z, w, d, h, c) => box(x + s * u, y + s * v, z * s, w * s, d * s, h * s, c)
    body += '<g data-item="' + k + '">'
    switch (k) {
      case 'bed':
      case 'sofa':
      case 'bath':
        part(0, 0, 0, 50, 30, 10, k === 'bath' ? white3 : blue3)
        part(1, 1, 10, 48, 28, 3, k === 'bath' ? '#a7d6e5' : white3)
        if (k === 'bed') {
          part(1, 3, 13, 9, 24, 3, white3)
          part(18, 1, 13, 31, 28, 2, '#88bdc2')
        }
        if (k === 'sofa') {
          part(0, 0, 10, 50, 6, 14, '#adc6e1')
          for (const u of [0, 45]) part(u, 6, 10, 5, 24, 9, '#a4bdd4')
        }
        break
      case 'desk':
      case 'dining':
        for (const u of [3, 42]) for (const v of [3, 19]) part(u, v, 0, 3, 3, 17, ink3)
        part(0, 0, 17, 49, 26, 3, wood3)
        if (k === 'desk') part(14, 3, 20, 20, 3, 14, '#446078')
        for (const u of k === 'desk' ? [18] : [4, 31]) {
          part(u, 28, 0, 12, 10, 10, blue3)
          part(u, 37, 8, 12, 2, 12, blue3)
        }
        break
      case 'plant':
      case 'light':
        part(15, 9, 0, 13, 13, 12, wood3)
        part(20, 14, 12, 2, 2, 23, ink3)
        part(12, 6, 30, 19, 19, k === 'plant' ? 17 : 6, k === 'plant' ? '#90b49f' : '#ffe6b4')
        break
      case 'shelf':
      case 'cabinet':
        part(0, 0, 0, 46, 16, k === 'shelf' ? 46 : 22, '#d7c6b1')
        for (let i = 0; i < (k === 'shelf' ? 3 : 1); i++)
          for (let j = 0; j < 7; j++)
            part(2 + j * 6, 16, i * 14 + 4, 5, 2, 10, [blue3, white3, '#b38978'][j % 3])
        break
      case 'machine':
      case 'heatPump':
      case 'ventilation':
        part(0, 0, 0, 48, 29, 30, '#c7d5e0')
        part(4, 29, 5, 24, 1, 21, '#536e89')
        for (let i = 0; i < 6; i++) part(32, 29, 4 + i * 4, 12, 1, 1, ink3)
        if (k === 'ventilation') part(11, 7, 30, 23, 13, 6, ink3)
        if (k === 'heatPump')
          body +=
            '<g transform="translate(' +
            p([x + 16 * s, y + 31 * s, 16 * s]) +
            ') skewY(30)"><circle r="' +
            9 * s +
            '" fill="#d2e6ef" stroke="#516981"/><path d="M-7 0H7M0-7V7M-5-5L5 5M-5 5L5-5" stroke="#516981"/></g>'
        break
      case 'tanks':
        for (let i = 0; i < 3; i++) {
          part(i * 19, 0, 0, 17, 18, 40, '#b4c8d6')
          part(i * 19 + 5, 4, 40, 6, 6, 5, ink3)
        }
        break
      case 'monitor':
        part(20, 10, 0, 3, 3, 26, ink3)
        part(8, 9, 25, 26, 4, 17, '#3f6574')
        break
      case 'board':
        part(2, 0, 0, 46, 3, 36, '#67928a')
        break
      case 'basin':
        part(5, 2, 0, 30, 23, 18, white3)
        part(9, 6, 18, 22, 15, 1, '#93b7cd')
        break
      case 'crate':
        part(5, 0, 0, 32, 31, 30, wood3)
        break
    }
    body += '</g>'
  }
  function floor(level) {
    box(0, 0, -12, W, D, 12, '#e1e9f1')
    const rooms = level.rooms,
      cols = Math.ceil(rooms.length / 2),
      rows = Math.ceil(rooms.length / cols)
    rooms.forEach((r, i) => {
      const row = Math.floor(i / cols),
        w = W / Math.min(cols, rooms.length - row * cols),
        d = D / rows
      const x = w * (i % cols),
        y = row * d
      body += '<g data-room="' + r.id + '"><title>' + escape(r.name) + '</title>'
      box(x + 1, y + 1, 0, w - 2, d - 2, 1, ['#f2e7d8', '#edf3f7', '#e0ebe7'][i % 3])
      for (let j = 1; j < 8; j++)
        edge([x + 2, y + (d * j) / 8, 1], [x + w - 2, y + (d * j) / 8, 1], '#c9d1da', 0.55)
      const h = row === 0 ? 68 : 32
      box(x, y, 0, w, 5, h, white3)
      if (!row) {
        for (let j = 0; j < 2; j++)
          box(x + w * (0.19 + j * 0.28), y + 5, 21, w * 0.26, 1, 37, '#bddcec')
      }
      box(x, y, 0, 5, d * 0.64, x ? 36 : 68, white3)
      if (opts.furnished) {
        const n = Math.min(3, r.items.length),
          s = Math.min(1.45, (w - 14) / (n * 57), (d - 12) / (Math.ceil(r.items.length / 3) * 49))
        r.items.forEach((k, j) =>
          object(
            k,
            x + 9 + (((j % 3) + 0.5) * (w - 14)) / n - 25 * s,
            y + d * (j < 3 ? 0.28 : 0.65),
            s,
          ),
        )
      }
      body += '</g>'
    })
    box(0, D - 4, 0, W, 4, 9, white3)
    box(W - 4, 0, 0, 4, D, 9, white3)
  }
  function roof() {
    box(0, 0, 0, W, D, 10, '#b7c8db')
    const sloped = ['pitched', 'gabled'].includes(b.roof),
      inset = b.roof === 'pitched' ? 86 : 0
    const a = [inset, D / 2, 85],
      c = [W - inset, D / 2, 85]
    if (sloped) {
      face([[W, 0, 10], c, [W, D, 10]], b.roof === 'pitched' ? '#46566d' : '#dce4ef')
      face([a, c, [W, D, 10], [0, D, 10]], '#62758b')
      for (let j = 1; j < 21; j++)
        edge([inset + ((W - 2 * inset) * j) / 21, D / 2, 85], [(W * j) / 21, D, 10], '#94a9bb')
    }
    if (b.roof === 'terrace') {
      box(245, 12, 10, 201, 246, 2, '#dbc5a7')
      for (let j = 0; j <= 8; j++) box(246 + j * 24, 256, 12, 2, 2, 32, ink3)
      box(246, 256, 44, 194, 2, 2, ink3)
      object('dining', 305, 105, 1.35)
      object('plant', 378, 168, 1)
    }
    if (b.equipment.includes('solar')) {
      const z = (y) => (sloped ? 12 + ((D - y) * 75) / (D / 2) : 14 + (D - y) * 0.12)
      for (let j = 0; j < 4; j++)
        for (let k = 0; k < 3; k++) {
          const x = 101 + j * 34,
            y = 151 + k * 32
          face(
            [
              [x, y, z(y)],
              [x + 33, y, z(y)],
              [x + 33, y + 31, z(y + 31)],
              [x, y + 31, z(y + 31)],
            ],
            '#345c89',
            '#c7dceb',
          )
        }
    }
  }
  const stages = []
  if (exploded) {
    if (!cut) stages.push(['Roof', roof])
    if (!cut && b.equipment.some((k) => k === 'heatPump' || k === 'ventilation'))
      stages.push([
        'Services',
        () => {
          box(0, 0, -12, W, D, 12, '#eef4fc')
          if (b.equipment.includes('heatPump')) object('heatPump', 70, 110, 2)
          if (b.equipment.includes('ventilation')) object('ventilation', 250, 96, 2)
        },
      ])
    for (const level of [
      ...(cut ? b.floors.slice(0, b.floors.indexOf(f) + 1) : b.floors),
    ].reverse())
      stages.push([level.name, () => floor(level)])
    if (b.basement)
      stages.push([
        'Basement',
        () => {
          box(0, 0, -12, W, D, 12, '#d6dee6')
          if (b.equipment.includes('tanks')) object('tanks', 110, 95, 2)
        },
      ])
  } else stages.push([f.name, () => floor(f)])
  const step = 474
  stages.forEach(([name, draw], i) => {
    body +=
      '<g transform="translate(287 ' + (110 + i * step) + ')"><title>' + escape(name) + '</title>'
    if (exploded) {
      if (i)
        for (const [x, y] of [
          [0, 0],
          [W, 0],
          [0, D],
          [W, D],
        ])
          body +=
            '<path d="M' +
            p([x, y, 0]) +
            'v-' +
            step +
            '" stroke="#b1c2d6" stroke-dasharray="4 6"/>'
      body +=
        '<text x="-265" y="-25" font-size="16" fill="#435f79">' +
        escape(name.slice(0, 18)) +
        '</text>'
    }
    draw()
    body += '</g>'
  })
  return [734, step * stages.length + 30, body]
}
