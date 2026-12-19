import { rect, path, times, group } from './symbols.js'
import { at, block, edge, horizontal, vertical, returnWall } from './frescoProjection.js'

const wood = ['#edb265', 'url(#oak)', '#90471d']
const linen = ['#fff8df', '#f3d9b8', '#d1ab85']
const enamel = ['#fff8e4', '#ded7bc', '#b8a892']
const steel = ['#b2bcc0', 'url(#metal)', '#556069']
const dark = ['#657078', '#3f4847', '#273332']
const ink = '#56301e'
const line = (d, c = ink, w = 1) => path(d, 'none', c, w)
const sofaInk = '#772f18'
const leather = ['#ea8344', 'url(#leather)', '#8c381c']
const seam = '#ffb578'

function sofa() {
  const arm = (x) =>
    block(x, 3, 7, 12, 47, 24, leather, sofaInk, 3) +
    edge(
      [
        [x + 2, 7, 31],
        [x + 2, 46, 31],
        [x + 10, 46, 31],
      ],
      seam,
      0.9,
    )
  const seat = (x) =>
    block(x, 16, 15, 34, 34, 9, ['url(#suede)', '#d0642d', '#9f401f'], sofaInk, 3) +
    edge(
      [
        [x + 3, 49, 23],
        [x + 31, 49, 23],
      ],
      seam,
      0.9,
    )
  const back = (x) =>
    block(x, 6, 16, 34, 10, 31, leather, sofaInk, 4) +
    at(
      x,
      16,
      21,
      vertical(
        line('M3 -4V-19Q3 -23 7 -23H28Q31 -23 31 -20V-6', seam, 0.85) +
          line('M5 -1l4 -3M28 -2l-3 -3', '#953b1e', 0.7),
      ),
    )
  const pillow = at(
    27,
    30,
    24,
    vertical(
      path('M-7 0Q-11 -7 -12 -20L-8 -22L11 -18L14 -2Z', '#c78c54', ink, 0.85) +
        path(
          'M-9 -1Q-9 -10 -12 -20Q-2 -17 8 -20Q8 -11 14 -2Q1 -4 -9 -1Z',
          'url(#pillow)',
          '#a45a2a',
          0.9,
        ) +
        line('M-10 -18l4 4M8 -18l-3 5M11 -4l-4 -2', '#cb9169', 0.7),
    ),
  )
  return (
    times(2, (i) =>
      edge(
        [
          [6 + 114 * i, 7, 0],
          [6 + 114 * i, 7, 8],
        ],
        ink,
        4,
      ),
    ) +
    times(2, (i) =>
      edge(
        [
          [6 + 114 * i, 44, 0],
          [6 + 114 * i, 44, 8],
        ],
        ink,
        4,
      ),
    ) +
    block(2, 2, 6, 122, 47, 9, ['#9b4120', '#a84522', '#76321d'], ink, 2) +
    block(2, 0, 10, 122, 6, 34, leather, sofaInk, 2) +
    arm(114) +
    times(3, (i) => back(80 - i * 34)) +
    times(3, (i) => seat(80 - i * 34)) +
    pillow +
    arm(0)
  )
}

function bed() {
  return (
    block(1, 2, 3, 96, 132, 11, wood) +
    block(0, 0, 1, 98, 6, 46, wood) +
    edge(
      [
        [3, 5, 45],
        [95, 5, 45],
      ],
      '#ffda92',
      1.6,
    ) +
    block(1, 6, 13, 96, 130, 12, linen, '#a47952', 3) +
    times(2, (i) =>
      block(51 - i * 44, 10, 25, 40, 25, 8, ['url(#pillow)', ...linen.slice(1)], '#b88863', 4),
    ) +
    block(0, 42, 19, 98, 92, 9, linen, '#b68b65', 3) +
    block(0, 77, 28, 98, 44, 2, ['#d7714c', '#b95331', '#a0452d'], '#863922', 1) +
    at(
      0,
      77,
      30,
      returnWall(rect(0, 0, 44, 19, '#ad4a2d', 0, 'stroke="#863922" stroke-width=".8"')),
    ) +
    times(4, (i) => {
      const y = [81, 84, 114, 117][i]
      return edge(
        [
          [0, y, 12],
          [0, y, 30],
          [98, y, 30],
        ],
        '#ffcc93',
        1,
      )
    }) +
    block(0, 39, 26, 98, 12, 4, linen, '#c59772', 1)
  )
}

function chair(x, y, near) {
  const back = y + (near ? 20 : 1)
  const leg = (u, v, h) =>
    edge(
      [
        [u, v, 0],
        [u, v, h],
      ],
      '#663510',
      3,
    ) +
    edge(
      [
        [u + 0.6, v, 1],
        [u + 0.6, v, h],
      ],
      '#c1833d',
      1,
    )
  return (
    times(2, (i) => leg(x + 2 + i * 19, y + (near ? 1 : 20), 18)) +
    block(x, y, 17, 23, 21, 3, wood) +
    times(2, (i) => leg(x + 2 + i * 19, back, 39)) +
    times(2, (i) => block(x, back - 1, 27 + i * 8, 23, 2, 5, wood))
  )
}
function dining() {
  const chairs = (near) => times(2, (i) => chair(64 - i * 50, near ? 85 : 0, near))
  return (
    chairs(false) +
    times(2, (i) =>
      times(2, (j) =>
        edge(
          [
            [8 + i * 84, 32 + j * 42, 0],
            [8 + i * 84, 32 + j * 42, 35],
          ],
          '#75390f',
          3.6,
        ),
      ),
    ) +
    block(4, 29, 30, 92, 48, 5, wood) +
    block(0, 26, 35, 100, 54, 4, wood) +
    edge(
      [
        [2, 78, 39],
        [98, 78, 39],
      ],
      '#ffedb4',
      1.4,
    ) +
    at(
      50,
      53,
      39,
      path('M-6 0Q-9 -8 -4 -12L-5 -15H5L4 -12Q9 -8 6 0Q0 3 -6 0Z', 'url(#pillow)', ink, 0.8) +
        times(
          9,
          (i) =>
            '<circle cx="' +
            (-10 + i * 2.5) +
            '" cy="' +
            (-16 - ((i * 7) % 10)) +
            '" r="3.3" fill="' +
            ['#643764', '#a77db1', '#66712a'][i % 3] +
            '"/>',
        ),
    ) +
    chairs(true)
  )
}

function cabinet() {
  return (
    block(1, 1, 0, 32, 25, 27, wood) +
    at(
      0,
      26,
      0,
      vertical(
        times(2, (i) =>
          group(
            3,
            -24 + i * 11,
            rect(0, 0, 28, 9, '#bc672c', 0.6, 'stroke="#6f3a18"') + line('M11 4h6', '#fed88d', 1.8),
          ),
        ),
      ),
    ) +
    block(0, 0, 27, 34, 27, 3, wood)
  )
}

function plant() {
  return at(
    28,
    28,
    0,
    path('M-11 -19H11L8 0Q0 4 -8 0Z', 'url(#clay)', ink) +
      rect(-13, -22, 26, 5, '#df9048', 1, 'stroke="#8e481a"') +
      times(
        9,
        (i) =>
          '<g transform="rotate(' +
          (i % 2 ? 1 : -1) * i * 6 +
          ' 0 -21)">' +
          line('M0 -21V-49', '#4f5c1f', 1.3) +
          group(
            0,
            -32 - (i % 4) * 4,
            path(
              'M0 0Q-14 -18 1 -31Q10 -15 0 0Z',
              ['#687723', '#414e15', '#909430'][i % 3],
              '#464716',
              0.8,
            ) + line('M0 0L1 -26', '#cfb957', 0.75),
          ) +
          '</g>',
      ),
  )
}
function lamp() {
  return (
    [
      [16, 2],
      [4, 24],
      [28, 24],
    ]
      .map(([x, y]) =>
        edge(
          [
            [x, y, 0],
            [16, 16, 57],
          ],
          '#754621',
          2.3,
        ),
      )
      .join('') +
    at(
      16,
      16,
      55,
      path('M-16 0L-10 -24Q0 -27 10 -24L16 0Q0 5 -16 0Z', 'url(#pillow)', '#a26434') +
        line('M-7 -21L-10 -3', '#fffbea', 3) +
        line('M-14 0Q0 -3 14 0', '#e8af65', 0.8),
    )
  )
}

function monitor() {
  return (
    block(8, 2, 0, 16, 10, 2, dark) +
    block(14, 3, 2, 4, 4, 11, steel) +
    block(0, 3, 11, 32, 4, 22, dark) +
    at(
      2,
      7,
      31,
      vertical(rect(0, 0, 28, 18, 'url(#pane)') + line('M3 13l8 -9M9 10l5 -6', '#a4d6db', 0.8)),
    )
  )
}
function desk() {
  return (
    times(2, (i) =>
      times(2, (j) =>
        edge(
          [
            [4 + 64 * i, 3 + j * 29, 0],
            [4 + 64 * i, 3 + j * 29, 32],
          ],
          ink,
          3,
        ),
      ),
    ) +
    block(0, 0, 32, 72, 35, 4, wood) +
    at(20, 3, 36, monitor(), 0.9) +
    at(22, 21, 36, horizontal(rect(0, 0, 26, 9, '#594638'))) +
    chair(25, 40, true)
  )
}
function shelf() {
  return (
    block(0, 0, 0, 56, 19, 62, wood) +
    at(
      0,
      19,
      0,
      vertical(
        times(3, (i) =>
          group(
            3,
            -59 + i * 19,
            rect(0, 0, 50, 16, '#60351c') +
              times(8, (j) =>
                rect(
                  1 + j * 6,
                  2 + (j % 3),
                  5,
                  14 - (j % 3),
                  ['#597272', '#efd098', '#bf6643'][j % 3],
                ),
              ),
          ),
        ),
      ),
    )
  )
}
function board() {
  return (
    times(2, (i) =>
      edge(
        [
          [6 + i * 50, 5, 0],
          [6 + i * 50, 5, 26],
        ],
        ink,
        2,
      ),
    ) +
    block(0, 3, 23, 62, 4, 35, wood) +
    at(
      2,
      7,
      56,
      vertical(rect(0, 0, 58, 31, '#385950') + line('M6 8h30m-30 6h44m-44 6h19', '#dfead8')),
    )
  )
}
function machine() {
  return (
    block(0, 0, 0, 67, 38, 44, steel) +
    at(
      5,
      38,
      39,
      vertical(
        rect(0, 0, 34, 24, 'url(#pane)') +
          rect(39, 0, 14, 10, '#3b4544') +
          rect(40, 14, 8, 4, '#c35733') +
          line('M0 29h32m-32 4h32', '#4b5553'),
      ),
    )
  )
}
function crate() {
  return (
    block(0, 0, 0, 37, 35, 34, wood) +
    at(0, 35, 0, vertical(line('M2 -32L35 -2M2 -2L35 -32', '#7c3d13', 2)))
  )
}
function basin() {
  return (
    block(3, 2, 0, 32, 24, 30, wood) +
    block(0, 0, 30, 38, 28, 5, enamel) +
    at(3, 5, 35, horizontal(rect(0, 0, 32, 20, '#88adb1', 6))) +
    at(18, 3, 35, line('M0 0v-8q0 -8 5 -4v3', '#56554e', 2))
  )
}
function bath() {
  return (
    block(0, 0, 0, 90, 44, 26, enamel, '#95846e', 4) +
    at(5, 4, 26, horizontal(rect(0, 0, 80, 36, '#83a8ad', 8) + rect(3, 3, 74, 30, '#b6d0cc', 8)))
  )
}

// Dimensions include the space occupied by chairs and lamp legs.
export const furniture = {
  sofa: [126, 50, sofa],
  bed: [98, 136, bed],
  dining: [100, 106, dining],
  cabinet: [34, 27, cabinet],
  plant: [56, 56, plant],
  light: [32, 32, lamp],
  desk: [72, 61, desk],
  shelf: [56, 19, shelf],
  board: [62, 10, board],
  monitor: [32, 12, monitor],
  machine: [67, 38, machine],
  crate: [37, 35, crate],
  basin: [38, 28, basin],
  bath: [90, 44, bath],
}
