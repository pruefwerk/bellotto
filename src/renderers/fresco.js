import { escape } from '../engine/model.js'
import { rect, path, times, group, use } from './symbols.js'
import { gradient } from '../styles/finishes.js'
import { gardenPaint, flowerBed } from './frescoGarden.js'
import {
  at,
  block,
  edge,
  project,
  vertical as front,
  horizontal,
  fromRear,
  roomDepth,
} from './frescoProjection.js'
import { furnishings, roomLayout } from './frescoRooms.js'

// Coordinates on the front, return and deck share the same two projected axes.
// Keep the roof and the facade on those axes when the cut moves between floors.
const width = 552
const depth = 192
const originX = 306
const originY = 640
const roofLift = 290
const level = 162
const plinth = 25
const entryX = width / 2
const stairWidth = 100
const stairLeft = entryX - stairWidth / 2
const risers = 5
const tread = 10
const landing = 20
const stairRun = landing + (risers - 1) * tread
const frontGarden = 111
const ink = '#593b2b'
const light = '#fff6db'
const line = (d, c = ink, w = 0.85) => path(d, 'none', c, w)
const transform = (matrix, body) => '<g transform="matrix(' + matrix + ')">' + body + '</g>'
const side = (body) => transform('1 .55 0 1 0 0', body)
const deck = (body) => fromRear(horizontal(body))
const limestone = 'url(#limestone)'

function windowFrame() {
  return (
    path('M-3 -5H59V90H-3Z', '#af8057', ink) +
    rect(0, 0, 56, 86, 'url(#pane)') +
    path('M1 43L24 0H43L2 72M25 86L55 29V53L38 86', '#fff5d548') +
    path('M2 85V2H54V85M27 1V85M1 28H55M1 55H55', 'none', '#283b44', 4) +
    line('M4 84V3H53M29 2V85M3 30H54M3 57H54', '#ffe2ad', 1.2) +
    path('M-9 -10H65L62 -3H-7ZM-8 85H65L62 92H-6Z', '#f4c890', ink, 0.9) +
    line('M-8 -9H64M-7 86H64', light, 2.4) +
    path('M-5 93H62L73 100H-1ZM64 -3L69 1V84H61Z', '#96614162', 'none')
  )
}
function entrance() {
  return (
    path('M-43 0V-95A43 43 0 0 1 43 -95V0Z', '#f0c797', ink, 1.3) +
    times(
      11,
      (i) => '<g transform="translate(0 -95) rotate(' + i * 18 + ')">' + line('M-43 0h12') + '</g>',
    ) +
    path('M-32 0V-95A32 32 0 0 1 32 -95V0Z', '#56351c', ink, 2) +
    path('M-28 -96A28 25 0 0 1 28 -96Z', 'url(#pane)', '#e1b063', 1.6) +
    line('M0 -96l-22 -15M0 -96v-24M0 -96l22 -15', '#cc994c', 1.6) +
    times(2, (i) =>
      group(
        -29 + i * 29,
        -92,
        rect(0, 0, 28, 92, 'url(#oak)') +
          path('M4 5H24V58H4ZM4 63H24V86H4Z', '#a15823', '#5c311a', 1.6) +
          line('M4 58H24V5M4 86H24V64', '#f7bc67', 1.7),
      ),
    ) +
    line('M0 -48h10', '#402115', 4) +
    line('M1 -49h8', '#ffce61', 2)
  )
}

export function frescoPaint() {
  return (
    '<defs>' +
    gradient('metal', '#685846', '#efdebf', '#867468') +
    gradient('limestone', '#f7d7a9', '#fff1d2', '#f6cc92') +
    gradient('return', '#bc916d', '#efd1af', '#ffe8cb') +
    gradient('pane', '#182d3e', '#538398', '#263948') +
    gradient('oak', '#ab6324', '#de903c', '#9d531c') +
    gradient('leather', '#ed8c4b', '#c95624', '#a63e1c') +
    gradient('suede', '#ef9d59', '#e97a37', '#d65d2a') +
    gradient('pillow', '#fff9de', '#ffe7bd', '#dba476') +
    gradient('solar', '#14203b', '#304973', '#142849') +
    '<linearGradient id="clay"><stop stop-color="#843417"/><stop offset=".18" stop-color="#da5823"/><stop offset=".52" stop-color="#ffab61"/><stop offset=".8" stop-color="#cb4c20"/><stop offset="1" stop-color="#85351c"/></linearGradient>' +
    '<pattern id="tiles" width="36" height="44" patternUnits="userSpaceOnUse">' +
    rect(0, 0, 36, 44, '#cf6128') +
    times(4, (i) =>
      group(
        (i % 2) * 18,
        Math.floor(i / 2) * 22,
        path('M0 0V22Q6 16 13 22V0Q6 -6 0 0Z', 'url(#clay)') +
          path('M0 3Q6 -3 13 3Q16 6 18 3', 'none', '#682813', 1.4) +
          line('M3 3Q6 1 10 3M5 5L5 15', '#ffc980', 0.85) +
          line('M13 3V23', '#752e19', 1.2) +
          (i === 1 ? path('M0 3H16V21H0Z', '#86270733') : ''),
      ),
    ) +
    '</pattern>' +
    '<pattern id="cells" width="11" height="12" patternUnits="userSpaceOnUse">' +
    line('M0 12V0H11', '#adc3d2', 0.92) +
    '</pattern>' +
    '<pattern id="parquet" width="84" height="30" patternUnits="userSpaceOnUse">' +
    rect(0, 0, 84, 30, '#e4a95c') +
    rect(0, 15, 84, 15, '#f1bd76') +
    line('M0 1H84M0 16H84M1 1V16M43 16V31', '#a06632', 0.88) +
    line('M4 5q16 -3 45 1M9 22q16 -2 31 0M52 27h24', '#ffda92', 1.2) +
    '</pattern>' +
    '<g id="casement">' +
    windowFrame() +
    '</g><g id="entry">' +
    entrance() +
    '</g>' +
    gardenPaint() +
    '</defs>'
  )
}

export function panels(x, y, w, h) {
  return (
    '<g data-equipment="solar">' +
    group(
      x,
      y,
      rect(4, 6, w, h, '#431f15', 2) +
        times(12, (i) =>
          group(
            ((i % 6) * w) / 6,
            (Math.floor(i / 6) * h) / 2,
            rect(0, 0, w / 6, h / 2, 'url(#solar)') +
              rect(0, 0, w / 6, h / 2, 'url(#cells)', 0, 'stroke="#f2e7cd" stroke-width="2.1"'),
          ),
        ),
    ) +
    '</g>'
  )
}

function roof(b) {
  const solar = b.equipment.includes('solar')
  const hip = b.roof === 'pitched'
  const flat = b.roof === 'flat' || b.roof === 'terrace'
  const eaves = front(
    path('M-16 0H568V9H-16Z', '#a56226', ink, 1.4) +
      times(11, (i) => group(i * 54, 8, path('M0 0v9l9 3V0Z', '#985321', ink))) +
      line('M-16 2H568', '#ffd17a', 2),
  )
  const base = side(path('M-206 -3H14V6H-206Z', '#d4a266', ink))
  if (flat)
    return (
      base +
      eaves +
      deck(
        rect(
          -12,
          -12,
          576,
          264,
          b.roof === 'terrace' ? 'url(#parquet)' : limestone,
          0,
          'stroke="#674231" stroke-width="2"',
        ) + (solar ? panels(61, 62, 395, 124) : ''),
      ) +
      (b.roof === 'terrace'
        ? front(
            line(
              'M-10 -40H562M-10 -31H562' + times(24, (i) => 'M' + (i * 24 - 10) + ' 0v-40'),
              ink,
              2,
            ),
          )
        : '')
    )
  const inset = hip ? 66 : 0
  const ridge = group(
    -96,
    -156.8,
    front(
      group(
        inset - 16,
        0,
        times(Math.ceil((width + 32 - 2 * inset) / 21), (i) =>
          group(
            i * 21,
            -4,
            path('M0 0Q11 -4 23 0L22 7H0Z', '#e77839', ink) + line('M2 0H19', '#ffbf70', 1.6),
          ),
        ),
      ),
    ),
  )
  const gable = hip
    ? transform(
        '1 .55 .770115 -.49276 -222 -108.66',
        path('M0 0L220 0L42 174Z', 'url(#tiles)', ink, 1.6),
      )
    : group(
        -16,
        4.64,
        side(
          path('M-206 0L-96 -104L14 0Z', 'url(#return)', ink, 1.5) +
            path('M-108 -22V-44A12 12 0 0 1 -84 -44V-22Z', 'url(#pane)', '#bb8652', 4) +
            line('M-96 -55V-22M-107 -39H-85M-111 -20H-81', '#f6d4a0', 2) +
            line('M-206 0L-96 -104L14 0', '#8c461f', 6) +
            line('M-206 0L-96 -104L14 0', '#f19b51', 2),
        ),
      )
  // Ridge to eave moves (110, 164.5) on screen. Hip insets are measured along the ridge.
  const slope = transform(
    '1 -.29 .55 .8225 -96 -156.8',
    path('M' + (inset - 16) + ' 0H' + (568 - inset) + 'L568 200H-16Z', 'url(#tiles)', ink, 1.8) +
      (solar ? panels(75, 38, 400, 128) : ''),
  )
  const chimney = group(
    446,
    -243,
    side(rect(-23, -53, 23, 53, 'url(#return)', 0, 'stroke="#5c3a21"')) +
      front(rect(0, -53, 23, 53, limestone, 0, 'stroke="#5c3a21"') + line('M0 -44H23')) +
      path('M-26 -68L3 -76L27 -63L0 -54Z', '#d45925', ink, 1.4) +
      path('M-16 -68L3 -73L17 -65L-1 -60Z', '#542814') +
      line('M-26 -65L0 -51L27 -60', '#a83d16', 3),
  )
  return base + gable + slope + ridge + chimney + group(14, 7.7, eaves)
}

function masonry(span, h, fill) {
  return (
    rect(0, 0, span, h, fill, 0, 'stroke="#674231"') +
    times(2, (i) =>
      group(
        i * (span - 22),
        0,
        times(7, (j) =>
          rect(0, (j * h) / 7, 22, h / 7, limestone, 0, 'stroke="#885730" stroke-width=".58"'),
        ),
      ),
    ) +
    rect(0, 4, span, 12, '#82522249') +
    rect(-5, -5, span + 10, 9, '#f1cb98', 0, 'stroke="#674231"') +
    line('M-4 -3h' + (span + 8), light, 3)
  )
}
function facade(n, basement) {
  const below = n * level
  return (
    side(
      group(
        -depth,
        0,
        rect(0, 0, depth, below + plinth, 'url(#return)') +
          times(n, (i) =>
            group(0, i * level, masonry(depth, level, 'url(#return)') + use('casement', 68, 35)),
          ) +
          rect(0, below, depth, plinth, '#c7a582', 0, 'stroke="#674231"'),
      ),
    ) +
    front(
      rect(0, below, width, plinth, 'url(#return)', 0, 'stroke="#674231"') +
        (basement
          ? times(4, (i) =>
              group(
                45 + 107 * (i < 2 ? i : i + 1),
                below + 6,
                rect(0, 0, 42, 12, '#73573d') + line('M2 3h38m-38 4h38', '#e4c195'),
              ),
            )
          : '') +
        times(n, (i) =>
          group(
            0,
            i * level,
            masonry(width, level, limestone) +
              times(5, (j) =>
                j === 2 && i === n - 1
                  ? use('entry', entryX, level)
                  : use('casement', 38 + j * 107, 39),
              ),
          ),
        ),
    )
  )
}

function rooms(f, furnished, wing) {
  const span = width / f.rooms.length
  const rear = fromRear(
    front(
      rect(0, -100, width, 100, limestone, 0, 'stroke="#5c3c28"') +
        rect(0, -8, width, 8, '#a16a38') +
        line('M0 -98H552', light, 4),
    ),
  )
  const right = group(
    width,
    -width * 0.29,
    side(
      rect(-depth, -100, depth, 100, 'url(#return)', 0, 'stroke="#5c3c28"') +
        use('casement', -161, -85, 0.83) +
        use('casement', -61, -85, 0.83) +
        line('M-192 -98H0', light, 4),
    ),
  )
  // Draw right to left so the near partitions hide the far edges of the rugs.
  const inside = f.rooms
    .map((r, i) => {
      const x = width - (i + 1) * span
      const layout = furnished ? roomLayout(r, span) : null
      const partition =
        i === f.rooms.length - 1
          ? ''
          : side(
              path('M-192 0V-36H-134V-15H0V0Z', limestone, ink, 1.3) +
                line('M-192 -35H-134V-15H0', light, 5) +
                line('M-192 -2H0', '#a0653c', 3),
            )
      return (
        '<g ' +
        (wing ? 'data-element="' + wing + '/floor/' + f.id + '/room/' : 'data-room="') +
        r.id +
        '"><title>' +
        escape(r.name) +
        '</title>' +
        group(
          x,
          -0.29 * x,
          deck(rect(0, 0, span, roomDepth, 'url(#parquet)', 0, 'stroke="#784922"')) +
            fromRear(
              front(
                rect(0, -95, span, 87, 'transparent') +
                  (!layout?.fitted && span > 61 ? use('casement', span * 0.5 - 21, -82, 0.76) : ''),
              ) + (layout ? furnishings(layout) : ''),
            ) +
            partition,
        ) +
        '</g>'
      )
    })
    .join('')
  return (
    rear +
    right +
    inside +
    side(
      rect(-depth, -29, depth, 29, limestone, 0, 'stroke="#6d4833"') +
        line('M-192 -28H0', light, 5),
    ) +
    front(
      rect(0, -23, width, 23, limestone, 0, 'stroke="#805937"') +
        line('M0 -22H552', light, 5) +
        times(3, (i) =>
          group(
            57 + 184 * i,
            0,
            rect(-8, -50, 76, 48, limestone, 0, 'stroke="#86532d"') +
              rect(0, -44, 60, 40, 'url(#pane)', 0, 'stroke="#422c21"') +
              line('M30 -44V-4M0 -24H60', '#d7bb94', 2) +
              line('M-7 -49H67', light, 4),
          ),
        ),
    )
  )
}
function planter(x) {
  return at(
    x,
    12,
    0,
    path('M-13 -21H13L9 0Q0 5 -9 0Z', 'url(#clay)', ink) +
      rect(-14, -24, 28, 5, '#e4974b', 2, 'stroke="#7a4928"') +
      line('M0 -21V-54M0 -29L-10 -43M0 -35L9 -49', '#73451e', 2.4) +
      use('oliveDark', 0, -43, 0.45) +
      use('oliveLight', 2, -51, 0.42),
  )
}
// Build solid courses from grade up. The top course ends at the threshold,
// and the bottom riser shares its entire lower edge with the first paver.
function entranceSteps() {
  const rise = plinth / risers
  const stone = [limestone, '#d7ad82', '#ba895e']
  return (
    '<g data-part="entrance-steps">' +
    times(risers, (i) => {
      const run = stairRun - i * tread
      return (
        block(stairLeft, 0, i * rise, stairWidth, run, rise, stone, '#825234') +
        edge(
          [
            [stairLeft + 1, run - 1, (i + 1) * rise],
            [stairLeft + stairWidth - 1, run - 1, (i + 1) * rise],
          ],
          light,
          1.3,
        )
      )
    }) +
    '</g>'
  )
}

function foreground(n) {
  return (
    flowerBed(198) +
    at(376, 0, 0, flowerBed(182)) +
    (n ? planter(stairLeft + stairWidth + 26) + entranceSteps() + planter(stairLeft - 26) : '') +
    use('olive', -12, 9, n ? 1.14 : 0.62) +
    use('olive', 610, -191, n ? 1.31 : 0.68)
  )
}
function lawn(n) {
  const pathDepth = frontGarden - stairRun
  const paving =
    rect(0, 0, stairWidth, pathDepth, '#e3bf9a', 0, 'stroke="#846a4f"') +
    times(2, (i) => line('M0 ' + ((i + 1) * pathDepth) / 3 + 'h' + stairWidth, '#98775b', 0.8)) +
    times(3, (j) => line('M' + ((j + 1) * stairWidth) / 4 + ' 0v' + pathDepth, '#98775b', 0.8))
  return (
    deck(
      rect(-60, -25, width + 164, roomDepth + 25 + frontGarden, 'url(#grass)') +
        rect(-15, 22, width + 64, 240, '#5d542755'),
    ) + (n ? at(stairLeft, stairRun, 0, horizontal(paving)) : '')
  )
}

function construction(n) {
  const h = n * level + plinth
  const d =
    times(3, (i) => {
      const x = -192 + i * 96
      return 'M' + x + ' ' + (-330 + x * 0.55) + 'V' + (h + x * 0.55 + 24)
    }) + times(n + 1, (i) => 'M-279 ' + (level * i - 153.45) + 'l304 167.2m-302 -166l122 -35.38')
  return (
    '<g opacity=".76" stroke-dasharray="17 4 2 3" pointer-events="none">' +
    line(d, '#416891', 0.95) +
    line('M552 -305V-160M360 -415V-270', '#416891', 1.25) +
    '</g>'
  )
}

// Map normalized positions onto the same deck used to draw the illustration.
// Room zero is on the right, and the entrance is on the front (y = 1).
export function frescoPoint(u, v, z = 0) {
  const [x, y] = project(width * (1 - u), roomDepth * (v - 1), z)
  return [originX + x, originY + y]
}
export function frescoRoofPoint(roof, u, v, offset = 0) {
  const slope = 1 - Math.abs(2 * v - 1)
  const rise =
    roof === 'gabled' ? slope : roof === 'pitched' ? Math.min(slope, 4 * u, 4 - 4 * u) : 0
  return frescoPoint(u, v, roofLift + 104 * rise + offset)
}

export function frescoCutaway(b, options, wing) {
  const index = b.floors.findIndex((f) => f.id === options.floor)
  if (index < 0) throw Error('Unknown floor')
  const h = 770 + index * level
  const body =
    frescoPaint() +
    group(
      originX,
      originY,
      group(0, index * level + plinth, lawn(index)) +
        construction(index) +
        facade(index, b.basement) +
        rooms(b.floors[index], options.furnished, wing) +
        group(0, index * level + plinth, foreground(index)) +
        '<g data-roof="' +
        b.roof +
        '">' +
        group(0, -roofLift, roof(b)) +
        '</g>',
    )
  return [
    1060,
    h,
    body +
      (options.transparent
        ? ''
        : '<rect width="100%" height="100%" pointer-events="none" opacity=".43" fill="url(#tooth)"/>'),
  ]
}
