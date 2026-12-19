import { rect, path, group, times } from './symbols.js'
import { at, block, horizontal, vertical, roomDepth } from './frescoProjection.js'
import { furniture } from './frescoFurniture.js'

const line = (d, c, w = 1) => path(d, 'none', c, w)
const roomWidth = 184
const usableDepth = roomDepth - 24
function rug() {
  return horizontal(
    rect(0, 0, 144, 122, '#ae4529', 0, 'stroke="#642e18"') +
      rect(6, 6, 132, 110, '#df953e', 0, 'stroke="#ffddb3" stroke-width="3"') +
      rect(12, 12, 120, 98, '#8e3a23', 0, 'stroke="#442b22" stroke-width="2"') +
      times(5, (i) =>
        times(4, (j) =>
          group(
            24 + i * 24,
            25 + j * 24,
            path('M0 -10L10 0L0 10L-10 0Z', i % 2 ? '#efb45a' : '#315258', '#efb579') +
              path('M0 -5L4 0L0 5L-4 0Z', '#f9dba5'),
          ),
        ),
      ),
  )
}

function kitchen() {
  const tiles =
    rect(0, -57, 168, 54, '#f5dbad') +
    times(6, (i) => line('M0 ' + (-51 + i * 6) + 'h168', '#c39267', 0.5)) +
    times(22, (i) => line('M' + 8 * i + ' -57v41', '#c39267', 0.5))
  const jars = times(9, (i) =>
    group(
      7 + (i % 5) * 15 + Math.floor(i / 5) * 96,
      -60,
      rect(
        0,
        -9 - (i % 3) * 3,
        9,
        9 + (i % 3) * 3,
        ['#bf772c', '#fff2c2', '#696347'][i % 3],
        2,
        'stroke="#674521" stroke-width=".8"',
      ) + line('M2 -7v5', '#fff5cd'),
    ),
  )
  const cabinets = times(6, (i) =>
    group(
      i * 28,
      -31,
      rect(0, 0, 28, 30, i === 4 ? '#302621' : '#4a5551', 0, 'stroke="#392919"') +
        rect(3, 3, 22, 23, 'none', 1, 'stroke="#a7926f" stroke-width=".7"') +
        line('M11 6h6', '#fdcc6d', 1.8),
    ),
  )
  return (
    vertical(tiles) +
    block(0, 0, 56, 168, 10, 3, ['#ecac6c', '#a55b26', '#6d3e1f']) +
    at(0, 6, 0, vertical(jars)) +
    block(0, 0, 0, 168, 24, 31, ['#96846b', '#302621', '#39433f']) +
    at(0, 24, 0, vertical(cabinets)) +
    block(0, 0, 31, 168, 26, 3, ['#f4ddbc', '#ebc49c', '#cca87c']) +
    at(
      0,
      0,
      34,
      horizontal(rect(26, 4, 30, 17, '#514a40', 2) + rect(115, 3, 30, 19, '#453f39', 1)),
    ) +
    at(38, 3, 34, line('M0 0v-8q0 -9 6 -4v4', '#5a4636', 2))
  )
}

// Presets and custom arrangements use the same floor coordinates and dimensions.
// Each tuple is the back left corner and optional uniform scale.
const presets = {
  living: { sofa: [13, 81], plant: [15, 9, 0.95], light: [145, 103] },
  dining: { dining: [42, 88], plant: [25, 32, 0.73] },
  bedroom: { bed: [22, 37], cabinet: [133, 35], light: [138, 92] },
}

function customLayout(items) {
  if (!items.length) return []
  // Pick the grid that fits the largest shared scale. Leave a gutter between
  // adjacent cells, including when several wide pieces have been added.
  let best = 0,
    cols = 1
  for (let n = 1; n <= items.length; n++) {
    const scale = Math.min(
      1,
      ...items.map((k) =>
        Math.min(
          (roomWidth / n - 10) / furniture[k][0],
          (usableDepth / Math.ceil(items.length / n) - 12) / furniture[k][1],
        ),
      ),
    )
    if (scale > best) {
      best = scale
      cols = n
    }
  }
  const rows = Math.ceil(items.length / cols)
  return items.map((k, i) => {
    const row = Math.floor(i / cols)
    const count = Math.min(cols, items.length - row * cols)
    const [w, d] = furniture[k]
    return [
      (roomWidth * ((i % cols) + 0.5)) / count - (w * best) / 2,
      (usableDepth * (row + 0.5)) / rows - (d * best) / 2,
      best,
    ]
  })
}

export function roomLayout(room, span) {
  const preset = !room.custom && presets[room.kind]
  const positions = preset ? room.items.map((k) => preset[k]) : customLayout(room.items)
  const scale = Math.min(1, span / roomWidth)
  const left = (span - roomWidth * scale) / 2
  const rear = (roomDepth - roomDepth * scale) / 2
  const pieces = room.items.map((kind, i) => {
    const [x, y, size = 1] = positions[i]
    const [w, d] = furniture[kind]
    return {
      kind,
      x: left + x * scale,
      y: rear + y * scale,
      w: w * size * scale,
      d: d * size * scale,
      scale: size * scale,
    }
  })
  // Grid rows share a centre line. Draw back rows first and work from
  // right to left within each row. Presets keep their explicit depth order.
  if (preset) {
    pieces.sort((a, b) => (a.x + a.w <= b.x ? 1 : b.x + b.w <= a.x ? -1 : a.y - b.y))
  } else {
    pieces.sort((a, b) => {
      const delta = a.y + a.d / 2 - (b.y + b.d / 2)
      return Math.abs(delta) < 0.001 ? b.x - a.x : delta
    })
  }
  return {
    pieces,
    scale,
    left,
    rear,
    rug: preset && room.kind !== 'dining',
    fitted: room.kind === 'dining' && !!preset && span >= 140,
  }
}

export function furnishings(layout) {
  const { pieces, scale, left, rear } = layout
  const carpet = layout.rug ? at(left + 18 * scale, rear + 78 * scale, 0, rug(), scale) : ''
  const counter = layout.fitted ? at(left + 8 * scale, 0, 0, kitchen(), scale) : ''
  const shadows = pieces
    .map(({ x, y, w, d }) => at(x, y, 0, horizontal(rect(1, 2, w, d, '#56280d36', 4))))
    .join('')
  return (
    carpet +
    counter +
    shadows +
    pieces
      .map(
        ({ kind, x, y, scale }) =>
          '<g data-item="' + kind + '">' + at(x, y, 0, furniture[kind][2](), scale) + '</g>',
      )
      .join('')
  )
}
