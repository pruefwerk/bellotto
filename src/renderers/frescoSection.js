import { escape } from '../engine/model.js'
import { gradient } from '../styles/finishes.js'
import { frescoPaint, panels } from './fresco.js'
import { items, plantRoom } from './section.js'
import { furnishings, group, path, rect, times, use } from './symbols.js'

// Use the same section coordinates as the room and equipment anchors in detail.
const x = 144,
  y = 126,
  width = 738,
  pitch = 82,
  clear = pitch - 5
const sienna = '#71452d',
  ink = '#263f38',
  cream = '#fff3d8'
const line = (d, color = sienna, w = 1) => path(d, 'none', color, w)
const trim = (x, y, w, h, fill, r = 0) =>
  rect(x, y, w, h, fill, r, 'stroke="#815335" stroke-width=".85"')
const transform = (m, body) => '<g transform="matrix(' + m + ')">' + body + '</g>'

function materials() {
  const { hvac, light } = furnishings()
  const chair =
    line('M2-30V0M14-15V0', sienna, 2) +
    trim(0, -31, 5, 16, 'url(#oak)', 1) +
    trim(0, -17, 16, 4, '#53716a', 1)
  const pieces = {
    hvac,
    dining:
      chair +
      transform('-1 0 0 1 75 0', chair) +
      line('M20-26V0M55-26V0', sienna, 3) +
      trim(10, -30, 55, 5, 'url(#oak)', 1) +
      path('M34-30Q29-37 35-39V-42H40V-39Q46-37 41-30Z', '#4a7774', '#344d4a', 0.8) +
      line('M37-42l-4-7m4 7l4-9', '#718534', 1.8),
    cabinet:
      line('M5-8V0M51-8V0', sienna, 3) +
      trim(0, -49, 56, 43, 'url(#oak)', 1) +
      times(
        2,
        (i) =>
          trim(3 + i * 26, -46, 24, 36, '#d49351', 1) + trim(6 + i * 26, -43, 18, 30, '#f3bf80', 1),
      ) +
      line('M23-30v5M33-30v5', sienna, 2.4) +
      trim(-1, -51, 58, 4, '#ad6c39', 1),
    light,
    sofa:
      line('M7-8v8M64-8v8', sienna, 3) +
      trim(3, -34, 65, 29, 'url(#leather)', 6) +
      times(3, (i) => trim(6 + 20 * i, -32, 19, 17, 'url(#suede)', 4)) +
      trim(4, -16, 63, 10, 'url(#leather)', 2) +
      times(2, (i) => trim(9 + 26 * i, -18, 26, 7, 'url(#suede)', 2)) +
      times(2, (i) => trim(i * 61, -22, 10, 17, 'url(#leather)', 4)) +
      path('M14-18l-3-10 12-2 3 11Z', 'url(#pillow)', sienna, 0.8) +
      line('M12-16H59', '#ffbe7b', 0.9),
    plant:
      line('M14-10v-36m0 12L4-42m10 22L2-31m12 6l12-12', '#5e642e', 1.4) +
      path(
        'M14-40Q7-47 16-57Q22-49 14-40M14-32Q-1-33 0-46Q11-46 14-32M14-20Q2-17 0-32Q12-31 14-20',
        '#768439',
        '#495727',
        0.6,
      ) +
      path('M14-32Q15-46 28-45Q26-34 14-32M14-15Q16-30 29-29Q26-18 14-15', '#506531') +
      path('M5-14h18l-3 14H8Z', 'url(#clay)', sienna) +
      trim(4, -16, 20, 4, '#e59252', 1),
    bed:
      trim(1, -34, 5, 33, 'url(#oak)', 1) +
      trim(4, -10, 74, 5, 'url(#oak)') +
      line('M6-6v6M74-6v6', sienna, 3) +
      trim(5, -21, 72, 12, 'url(#pillow)', 3) +
      trim(7, -27, 21, 7, '#fff9e9', 3) +
      trim(27, -23, 48, 15, '#588383', 2) +
      trim(27, -23, 9, 15, '#a8c1ac', 1) +
      line('M40-20H72M40-11H72', '#c4d2b8'),
    picture:
      trim(0, 0, 35, 23, '#fef4d9') +
      rect(3, 3, 29, 17, '#b3d2d6') +
      '<circle cx="23" cy="8" r="3" fill="#ffdc8a"/>' +
      path('M3 16L13 9L25 20H3Z', '#89965a') +
      path('M6 20Q20 9 32 14V20Z', '#506e58'),
  }
  return (
    frescoPaint() +
    '<defs>' +
    gradient('plaster', '#e8c69f', '#fffaea', '#f5e1c4') +
    gradient('utility', '#c4cbc3', '#f1f0df', '#d8ddd1') +
    '<pattern id="soil" width="12" height="12" patternUnits="userSpaceOnUse">' +
    rect(0, 0, 12, 12, '#f2dfbe') +
    line('M-1 1L1-1M0 12L12 0M11 13L13 11', '#d7bb91', 0.8) +
    '</pattern>' +
    Object.entries(pieces)
      .map(([id, shape]) => '<g id="' + id + '">' + shape + '</g>')
      .join('') +
    '</defs>'
  )
}

function roof(type, solar) {
  const eaves =
    trim(-14, -2, 766, 7, '#c38651') +
    line('M-13 0H751', '#ffda92', 1.5) +
    path('M752-2l44-24v7L752 5Z', '#8e5536', sienna)
  if (type === 'pitched') {
    const chimney = (at, k) =>
      group(
        at,
        -74,
        trim(0, -24, 24, 24, 'url(#limestone)') +
          path('M24 0l8-5v-24l-8 5Z', '#c28e63', sienna) +
          trim(-3, -27, 30, 5, '#c45927') +
          path('M-3-27l9-5h30l-9 5Z', '#ef9753', sienna) +
          line('M2-18h21', '#cf9d6c'),
        k,
      )
    return (
      path('M684-78L796-24L752 0Z', '#a14c2b', sienna, 1.4) +
      times(9, (i) => line('M684-78L' + (754 + i * 4.5) + ' ' + (-1 - i * 2.5), '#753c25', 0.8)) +
      // Scale the tile courses vertically to account for the foreshortened roof.
      transform('.72 0 0 .50 0 0', path('M-19 0L144-156H950L1044 0Z', 'url(#tiles)', sienna, 2.4)) +
      line('M-14 0L104-78H684L752 0', '#833e20', 4) +
      line('M-13 0L104-79H684L752 0', '#ffae62', 2) +
      chimney(148, 0.72) +
      chimney(600, 1) +
      (solar ? transform('.74 0 -.19 .57 249 -64', panels(0, 0, 390, 90)) : '') +
      eaves
    )
  }
  if (type === 'gabled') {
    const slope = (side, dx) =>
      '<g data-roof-slope="' +
      side +
      '">' +
      transform(
        dx + ' .2 -.55 .3 413 -104',
        rect(0, 0, 400, 80, 'url(#tiles)') +
          (solar && side === 'right' ? panels(65, 12, 270, 54) : ''),
      ) +
      '</g>'
    return (
      slope('left', -0.9575) +
      slope('right', 0.9575) +
      path('M-14 0L369-80L752 0Z', 'url(#limestone)', sienna) +
      line('M-14 0L369-80L413-104L796-24M369-80L752 0', '#874025', 5) +
      line('M-14-1L369-81L413-105L796-25M369-81L752-1', '#f49752', 2) +
      use('casement', 354, -56, 0.54) +
      eaves
    )
  }
  return (
    path('M-14-2L30-26H796L752-2Z', '#e7c499', sienna) +
    (solar ? transform('.8 0 -.32 .5 130 -58', panels(0, 0, 315, 90)) : '') +
    (type === 'terrace'
      ? use('plant', 478, -8) +
        use('dining', 544, -8) +
        use('plant', 672, -8) +
        line('M450-36H740', ink, 2) +
        times(15, (i) => line('M' + (450 + 20 * i) + '-36V-2', ink))
      : '') +
    eaves
  )
}

function stairwell(roof) {
  const wall = rect(0, 0, 94, clear, 'url(#plaster)')
  if (roof)
    return (
      wall +
      trim(31, 21, 32, 56, 'url(#oak)') +
      trim(35, 25, 24, 26, 'url(#pane)') +
      line('M47 25v26M35 37h24M54 57h5', cream, 1.5)
    )
  return (
    wall +
    path('M0 0H16L79 41H94V46H78L15 5H0Z', '#d4b28e', '#b99269') +
    path('M0 77V72H12' + 'h6v-4'.repeat(12) + 'H94V30H85L16 77Z', '#ffdfab', sienna, 1.3) +
    line('M10 55L83 6H94', ink, 2) +
    times(7, (i) => line('M' + (12 + i * 12) + ' ' + (54 - i * 8) + 'v18', ink, 1.15))
  )
}

function interior(room, w, variant, furnished) {
  const wall = line('M4 71H' + w, '#c89e70') + rect(3, 73, w - 3, 4, '#dfa86a')
  if (!furnished || !room.items.length) return wall
  const gap = w > 140 ? 19 : 9
  const span = room.items.reduce((sum, k) => sum + items[k][0] + gap, -gap)
  const scale = Math.min(0.82, (w - 16) / span)
  let left = 8 + (w - 16 - span * scale) * [0.24, 0.72, 0.44][variant % 3]
  return (
    wall +
    room.items
      .map((k) => {
        const [advance, shape] = items[k]
        const art =
          ['sofa', 'bed'].includes(k) && scale > 0.67 ? use('picture', (advance - 35) / 2, -63) : ''
        const piece = ['plant', 'sofa', 'bed'].includes(k) ? use(k, 0, 0) : shape
        const rug = ['sofa', 'bed', 'dining'].includes(k)
          ? rect(-5, -1, advance + 10, 1.8, '#9b4832', 0.7)
          : ''
        const svg = group(left, clear - 1, art + rug + piece, scale)
        left += (advance + gap) * scale
        return '<g data-item="' + k + '">' + svg + '</g>'
      })
      .join('')
  )
}

function landscape(grade, depth) {
  const hedge = (at, n) =>
    group(
      at,
      grade,
      times(
        n,
        (i) =>
          use('oliveDark', i * 18, -6, 0.36) +
          use('oliveLight', i * 18 - 2, -10, 0.28) +
          (i % 3 === 1 ? use('lavender', i * 18, -3, 0.43) : ''),
      ),
    )
  // The gutter to the left of the foundation stays clear, even on a transparent page.
  return (
    rect(x, grade, 890, depth + 15, 'url(#soil)') +
    use('olive', 981, grade - 2, 0.65) +
    hedge(57, 5) +
    hedge(903, 7) +
    line('M31 ' + grade + 'H1034', '#7b803e', 2.4)
  )
}

// Fit the label in drawing units without relying on a browser to measure text.
// Reserve a full glyph for the ellipsis and keep the full name in the title.
function labelText(name, space, size) {
  let text = ''
  for (const char of name) {
    space -= size * (/[a-z0-9 ]/.test(char) && char !== 'm' && char !== 'w' ? 0.72 : 1.12)
    if (space < 0) return escape([...text].slice(0, -1).join('') + '…')
    text += char
  }
  return escape(text)
}

function levelLabel(name, top) {
  return (
    line('M115 ' + (top + 39) + 'h21', '#977453', 1.1) +
    '<circle cx="139" cy="' +
    (top + 39) +
    '" r="2.4" fill="#92653e"/>' +
    '<text x="107" y="' +
    (top + 44) +
    '" text-anchor="end" fill="' +
    ink +
    '" font-size="15" font-weight="600">' +
    labelText(name, 104, 15) +
    '</text>'
  )
}

export function frescoSection(b, { furnished = true, transparent }, wing) {
  const floors = [null, ...b.floors.slice().reverse(), ...(b.basement ? [null] : [])]
  const grade = y + (1 + b.floors.length) * pitch,
    bottom = y + floors.length * pitch
  const facade = transform(
    '1 -.545 0 1 882 126',
    trim(0, 0, 44, grade - y, 'url(#return)') +
      times(floors.length - Number(b.basement), (i) =>
        group(
          0,
          i * pitch,
          trim(0, 0, 44, 5, '#d09962') +
            transform('.245 0 0 .48 4 20', use('casement', 0, 0) + use('casement', 88, 0)),
        ),
      ),
  )
  let svg = materials() + facade + landscape(grade, bottom - grade)
  for (const [i, level] of floors.entries()) {
    const top = y + i * pitch
    const name = level?.name ?? (i ? 'Basement' : 'Roof')
    svg +=
      '<g><title>' +
      escape(name) +
      '</title>' +
      levelLabel(name, top) +
      '</g>' +
      rect(x, top, width, clear, '#d8b484')
    const rooms = level?.rooms ?? [null],
      span = 633 / rooms.length,
      w = span - 3
    for (const [j, room] of rooms.entries()) {
      const label = room
        ? room.name[0].toUpperCase() + room.name.slice(1)
        : i
          ? 'Plant room'
          : 'Roof services'
      const title =
        '<text x="11" y="19" font-weight="600" font-size="12" fill="' +
        ink +
        '">' +
        labelText(label, w - 16, 12) +
        '</text>'
      const body =
        trim(0, 0, w, clear, room ? 'url(#plaster)' : 'url(#utility)') +
        rect(0, 0, 4, clear, '#a9734338') +
        (room
          ? interior(room, w, i + j, furnished)
          : plantRoom(w, clear, !i, b.equipment, 'fresco')) +
        title
      const cell = group(x + 4 + j * span, top, body)
      const id =
        room &&
        (wing
          ? 'data-element="' + wing + '/floor/' + level.id + '/room/' + room.id + '"'
          : 'data-room="' + room.id + '"')
      svg += room ? '<g ' + id + '><title>' + escape(room.name) + '</title>' + cell + '</g>' : cell
    }
    svg +=
      group(783, top, stairwell(!i)) +
      trim(x, top + clear, width, 5, '#bb8350') +
      line('M144 ' + (top + clear + 1) + 'h738', '#ffe1a3')
  }
  for (const at of [x, 778, 877]) svg += trim(at, y, 5, bottom - y, '#d5a570')
  svg +=
    trim(x - 8, bottom, width + 16, 6, '#ad9373') +
    '<g data-roof="' +
    b.roof +
    '">' +
    group(x, y, roof(b.roof, b.equipment.includes('solar'))) +
    '</g>'
  if (!transparent)
    svg +=
      '<rect width="100%" height="100%" pointer-events="none" opacity=".29" fill="url(#tooth)"/>'
  return [1060, bottom + 32, svg]
}
