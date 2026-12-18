import { escape } from '../../src/engine/model.js'
import { cap, items } from '../../src/renderers/section.js'
import { defs, group, path, rect, times, use } from '../../src/renderers/symbols.js'

const ink = '#495a70'
const edge = '#8596a7'
const lightEdge = '#cbd5de'
const line = (d, stroke = edge, width = 1) => path(d, 'none', stroke, width)
const sideDepthX = 44
const sideDepthY = -21
const gableDepthY = -32

function materials() {
  return `<defs>
    <linearGradient id="section-wall" x2="0" y2="1">
      <stop stop-color="#d9e2ec"/><stop offset=".35" stop-color="#edf2f6"/>
      <stop offset=".66" stop-color="#f7f9fa"/><stop offset="1" stop-color="#e0e7ed"/>
    </linearGradient>
    <linearGradient id="section-roof" x2="0" y2="1">
      <stop stop-color="#78889b"/><stop offset=".55" stop-color="#53647a"/>
      <stop offset="1" stop-color="#2f3d50"/>
    </linearGradient>
    <linearGradient id="section-facade" x2="1" y2="0">
      <stop stop-color="#899caf"/><stop offset=".22" stop-color="#9dafc1"/>
      <stop offset="1" stop-color="#c1ccda"/>
    </linearGradient>
    <linearGradient id="section-glass" x2="1" y2="1">
      <stop stop-color="#b6c6d3"/><stop offset=".44" stop-color="#eaf2f8"/>
      <stop offset=".48" stop-color="#d4e0ea"/><stop offset="1" stop-color="#a8bac9"/>
    </linearGradient>
    <filter id="section-furniture" color-interpolation-filters="sRGB">
      <feColorMatrix type="matrix" values=".271 .372 .037 0 .30 .111 .532 .037 0 .335 .111 .372 .197 0 .38 0 0 0 1 0"/>
    </filter>
    <pattern id="section-paper" width="12" height="12" patternUnits="userSpaceOnUse">
      <rect width="12" height="12" fill="#f7f9fc"/>
      <circle cx="2" cy="2" r=".65" fill="#dbe4ed"/>
    </pattern>
    <pattern id="section-earth" width="8" height="8" patternUnits="userSpaceOnUse">
      <rect width="8" height="8" fill="#ecf1f5"/>
      <path d="M-2 2l4-4M0 8l8-8M6 10l4-4" stroke="#b3c2d0" stroke-width=".85"/>
    </pattern>
  </defs>`
}

function chimney(x, y, w, h) {
  return group(
    x,
    y,
    rect(0, -h, w, h, '#aebccc') +
      path(`M${w} 0l6-3v-${h}l-6 3Z`, '#72869b') +
      line(`M1 ${4 - h}h${w - 2}`, '#cbd5e1') +
      path(`M-3 ${-h}l6-4h${w + 6}l-6 4Z`, '#8799ad') +
      rect(-3, -h, w + 6, 4, '#45576d'),
  )
}

function pitchedRoof(x, y, w, solar) {
  const left = -14
  const right = w + 13
  const ridgeLeft = 111
  const ridgeRight = w - 42
  const rise = 64
  const facePoint = (u, v) => {
    const ridge = ridgeLeft + (ridgeRight - ridgeLeft) * u
    const eave = left + (right - left) * u
    return [Math.round(ridge + (eave - ridge) * v), Math.round(-rise * (1 - v))].join(' ')
  }
  const panel = (u, v, width, height, fill, stroke) =>
    path(
      `M${facePoint(u, v)}L${facePoint(u + width, v)}L${facePoint(u + width, v + height)}L${facePoint(u, v + height)}Z`,
      fill,
      stroke,
      0.65,
    )
  return group(
    x,
    y,
    path(`M${ridgeRight} -${rise}L${w + 57} -21L${right} 0Z`, '#38475c', ink, 2) +
      path(
        `M${left} 0L${ridgeLeft} -${rise}H${ridgeRight}L${right} 0Z`,
        'url(#section-roof)',
        ink,
        2,
      ) +
      times(31, (i) => {
        const u = (i + 1) / 32
        return (
          line(`M${facePoint(u, 0.035)}L${facePoint(u, 0.95)}`, '#314256', 1.8) +
          line(`M${facePoint(u + 0.002, 0.035)}L${facePoint(u + 0.002, 0.95)}`, '#a1b0bf', 0.85)
        )
      }) +
      (solar
        ? times(8, (i) =>
            panel(
              0.38 + (i % 4) * 0.067,
              0.41 + Math.floor(i / 4) * 0.23,
              0.064,
              0.22,
              '#365370',
              '#8da4ba',
            ),
          )
        : '') +
      chimney(156, -rise + 3, 14, 14) +
      chimney(222, -rise + 2, 10, 9) +
      chimney(w - 127, -rise + 3, 36, 22) +
      rect(left, -2, right - left, 7, '#324257') +
      path(`M${right} -2l44-20v6l-44 21Z`, '#2e3e52') +
      line(`M${left} 3H${right}l44-20`, '#aabac9', 1),
  )
}

function gabledRoof(x, y, w, solar) {
  const left = -14
  const right = w + 14
  const ridge = w / 2
  const rise = 94
  const coordinate = (n) => Math.round(n * 10) / 10
  // Both slopes meet at the same projected ridge and use the wall's depth offset.
  const slopePoint = (eave, down, back) =>
    `${coordinate(ridge + (eave - ridge) * down + sideDepthX * back)} ${coordinate(-rise * (1 - down) + gableDepthY * back)}`
  const drawSlope = (eave, side, fill) =>
    `<g data-roof-slope="${side}">` +
    path(
      `M${slopePoint(eave, 0, 0)}L${slopePoint(eave, 0, 1)}L${slopePoint(eave, 1, 1)}L${slopePoint(eave, 1, 0)}Z`,
      fill,
      ink,
      1.7,
    ) +
    times(7, (i) => {
      const back = (i + 1) / 8
      return (
        line(`M${slopePoint(eave, 0.02, back)}L${slopePoint(eave, 0.98, back)}`, '#304359', 1.7) +
        line(
          `M${slopePoint(eave, 0.02, back + 0.022)}L${slopePoint(eave, 0.98, back + 0.022)}`,
          '#9bafc1',
          0.85,
        )
      )
    }) +
    (side === 'right' ? solarPanels : '') +
    '</g>'
  const solarPanels = solar
    ? '<g data-equipment="solar">' +
      times(8, (i) => {
        const down = 0.23 + (i % 4) * 0.148
        const back = 0.18 + Math.floor(i / 4) * 0.33
        return path(
          `M${slopePoint(right, down, back)}L${slopePoint(right, down + 0.138, back)}L${slopePoint(right, down + 0.138, back + 0.29)}L${slopePoint(right, down, back + 0.29)}Z`,
          '#365370',
          '#9bb1c4',
          0.7,
        )
      }) +
      '</g>'
    : ''
  const atticVent = group(
    ridge - 19,
    -53,
    rect(-2, -2, 42, 27, '#eaf0f5', 1, 'stroke="#a5b4c3"') +
      rect(0, 0, 38, 23, '#8194a7', 1) +
      times(5, (i) => line(`M3 ${4 + i * 4}h32`, '#cbd6df', 1)),
  )
  return (
    '<g data-roof="gabled">' +
    '<defs><linearGradient id="section-gable-left" x2="0" y2="1"><stop stop-color="#8595a7"/><stop offset="1" stop-color="#4f647b"/></linearGradient></defs>' +
    group(
      x,
      y,
      drawSlope(left, 'left', 'url(#section-gable-left)') +
        drawSlope(right, 'right', 'url(#section-roof)') +
        line(`M${slopePoint(right, 0, 0)}L${slopePoint(right, 0, 1)}`, '#374c63', 2.6) +
        path(`M${left} 0L${ridge} -${rise}L${right} 0Z`, 'url(#section-wall)', edge) +
        times(7, (i) => {
          const t = (i + 1) / 9
          const a = Math.round(left + (ridge - left) * t + 5)
          const b = Math.round(right + (ridge - right) * t - 5)
          return line(`M${a} ${-Math.round(rise * t)}H${b}`, '#c5d1dc', 0.8)
        }) +
        atticVent +
        path(
          `M${right} 0l${sideDepthX} ${gableDepthY}v5l-${sideDepthX} ${-gableDepthY}Z`,
          '#324257',
        ) +
        line(`M${left} 0L${ridge} -${rise}L${right} 0`, '#34465d', 4.5) +
        line(`M${left} 2L${ridge} ${2 - rise}L${right} 2`, '#a7b7c7', 1.05) +
        rect(left, 1, right - left, 4, '#60758b') +
        line(`M${left} 4H${right}l${sideDepthX} ${gableDepthY}`, '#b0bfce', 1.1),
    ) +
    '</g>'
  )
}

function sideElevation(x, y, h, levels, gabled) {
  const wall =
    path(
      `M0 0L${sideDepthX} ${sideDepthY}V${levels * h + sideDepthY}L0 ${levels * h}Z`,
      'url(#section-facade)',
      ink,
    ) +
    times(levels, (i) =>
      group(
        0,
        i * h,
        line('M0 4L44-17', '#7b8fa6', 4) +
          line('M0 7L44-14', '#b9c8d7', 1.2) +
          path('M6 23L19 17V60L6 66ZM24 14L37 8V51L24 57Z', 'url(#section-glass)', '#5e748b', 2.4) +
          line('M7 42L18 37M25 33L36 28M5 67L20 60M23 58L38 51', '#e0e9f1', 1.35),
      ),
    )
  return group(
    x,
    y,
    gabled
      ? `<g transform="matrix(1 ${(gableDepthY - sideDepthY) / sideDepthX} 0 1 0 0)">${wall}</g>`
      : wall,
  )
}

function planting(x, y, size) {
  return group(
    x,
    y,
    path(
      'M0-24Q-30-23-32-53Q-48-76-24-89Q-22-117 4-112Q28-114 29-91Q51-75 34-56Q33-26 0-24Z',
      '#a8bfb0',
    ) +
      path('M0-24Q23-56 4-112Q28-114 29-91Q51-75 34-56Q33-26 0-24Z', '#8ba99c') +
      line('M-3 0L2-87M0-42L-19-63M1-60L19-77M1-74L-10-88', '#718b80', 2.6),
    size,
  )
}

function garden(x, y, w, depth) {
  return group(
    x - 115,
    y,
    rect(0, 0, w + 259, depth + 18, 'url(#section-earth)') +
      line(`M-8 0H${w + 267}`, '#8b9c91', 1.8) +
      path(`M5 0Q20-13 34-4Q42-24 64-5Q87-14 102 0M${w + 157} 0q25-20 45-6q16-10 34 6`, '#a9bca8') +
      planting(w + 206, 0, 0.88) +
      planting(w + 248, 0, 0.53),
  )
}

function stairwell(w, h, roof) {
  const backdrop = rect(0, 0, w, h, '#e0e7ef') + rect(4, 4, w - 8, h - 7, '#e8eef4')
  if (roof)
    return (
      backdrop +
      path('M17 81L81 35v5L25 81Z', '#c4d2df') +
      rect(30, 26, 34, h - 28, '#a5b6c8', 0, 'stroke="#8297ac"') +
      rect(34, 30, 26, 25, 'url(#section-glass)') +
      line('M56 61h5', '#63798f', 1.5)
    )
  const flight =
    path('M4 78h12l63-51h13v6H81L20 83H4Z', '#b1c0cf', '#8ca0b4', 0.75) +
    line('M4 77h8' + 'h5.5v-4.55'.repeat(11) + 'H92', '#556c83', 1.4) +
    line('M10 58L75 5H92M13 57v19M37 37v20M59 19v20M75 5v21', '#647b92', 1.5) +
    line('M12 81L79 28H92', '#cdd9e4', 1)
  return (
    backdrop +
    path('M4 4h12l65 46h11v5H80L13 9H4Z', '#bacada') +
    line('M16 4L81 51H92', '#8ea3b8', 1) +
    flight
  )
}

function artwork(x, y, variant) {
  const color = variant % 2 ? '#c1cdd9' : '#becdcd'
  return group(
    x,
    y,
    rect(0, 0, 23, 28, '#fafbfd', 0, 'stroke="#aebdcb"') +
      rect(3, 3, 17, 22, '#edf2f6') +
      path('M4 23v-6l6-6 5 5 4-2v9Z', color) +
      '<circle cx="15.5" cy="8" r="2.5" fill="#c6d3de"/>',
  )
}

function pottedPlant() {
  const leaves = [
    'M14-36Q5-39 4-48Q12-48 14-36Z',
    'M15-31Q15-41 27-44Q27-33 15-31Z',
    'M13-23Q4-24 0-35Q10-36 13-23Z',
    'M14-17Q17-29 28-29Q26-18 14-17Z',
    'M15-43Q12-52 18-56Q23-50 15-43Z',
  ]
  return (
    line('M14-8V-45M14-24l-8-7M14-18l9-7M14-32l9-7', '#799589', 1) +
    leaves.map((leaf, i) => path(leaf, i % 2 ? '#97b3a5' : '#aac0b4')).join('') +
    path('M5-12h18l-3 12H8Z', '#c4d2de', '#a6b8c6') +
    rect(4, -15, 20, 3, '#d7e1e9', 0.5, 'stroke="#a6b8c6"')
  )
}

function pendant() {
  return (
    line('M0 0v20', '#a0afbd') +
    path('M-10 29Q-9 20 0 20Q8 20 10 29Z', '#a8b7c8') +
    line('M-8 29H8', '#cdd8e1')
  )
}

function roomFittings(room, w, h, variant, options) {
  const home = ['living', 'dining', 'bedroom'].includes(room.kind)
  const win = Math.round((w - 36) * 0.61)
  const backdrop =
    line(`M4 ${h - 5}H${w - 1}`, lightEdge) +
    (!home && w >= 90
      ? rect(win, 16, 36, 38, '#b8c6d1') +
        rect(win + 2, 18, 32, 34, 'url(#section-glass)') +
        line(`M${win + 18} 18v34m-16-16h32`, '#a2b3c2') +
        rect(win - 2, 53, 40, 2, '#cdd8e1')
      : '')
  if (!options.furnished || !room.items.length) return backdrop
  const gap = w > 140 ? 20 : 10
  const width =
    room.items.reduce((sum, name) => sum + items[name][0], 0) + gap * (room.items.length - 1)
  const scale = Math.min(0.89, (w - 16) / width)
  const position = (w - width * scale) * [0.23, 0.73, 0.42][variant % 3]
  const tone = options.style === 'siteframe' ? ' filter="url(#section-furniture)"' : ''
  const obstructions = []
  let x = 0
  let lighting = ''
  const furniture = room.items
    .map((name) => {
      const [advance, shape] = items[name]
      const plant = name === 'plant'
      const hangingLight = name === 'light' && home && variant % 3 === 1
      const diningLight =
        name === 'dining' && room.kind === 'dining' && w > 130 && !room.items.includes('light')
      const left = position + x * scale
      if (hangingLight || diningLight) {
        const center = left + (advance * scale) / 2
        const lamp = group(center, 2, pendant())
        lighting += hangingLight ? `<g data-item="light">${lamp}</g>` : lamp
        obstructions.push([center - 13, center + 13])
      }
      if (
        !hangingLight &&
        ['plant', 'light', 'cabinet', 'shelf', 'board', 'monitor'].includes(name)
      )
        obstructions.push([left - 10 * scale, left + advance * scale])
      const piece = hangingLight
        ? ''
        : `<g data-item="${name}"${plant ? '' : tone}>${group(x, 0, plant ? pottedPlant() : shape)}</g>`
      x += advance + gap
      return piece
    })
    .join('')
  const artX = [0.63, 0.28, 0.76, 0.43, 0.14]
    .map((_, i, slots) => Math.round(w * slots[(i + variant) % slots.length]))
    .find((slot) => obstructions.every(([left, right]) => slot + 27 < left || slot - 4 > right))
  const accents =
    home && w > 130 && artX !== undefined ? artwork(artX, 24 + (variant % 2) * 2, variant) : ''
  return backdrop + accents + lighting + group(position, h - 2, furniture, scale)
}

function plantRoom(width, height, roof, equipment, style) {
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

export function gallerySection(building, options) {
  const gabled = (building.profile ?? building.roof) === 'gabled'
  const x = 144,
    y = gabled ? 146 : 110,
    w = 738,
    h = 88,
    stair = 99
  const exposed = building.floors.length + 1
  const grade = y + exposed * h
  const depth = building.basement ? h : 0
  const bottom = grade + depth
  const levels = [null, ...building.floors.slice().reverse(), ...(building.basement ? [null] : [])]
  const height = bottom + 32
  const paper =
    options.style === 'siteframe' && !options.transparent
      ? rect(0, 0, 1060, height, 'url(#section-paper)')
      : ''
  let svg =
    defs() +
    materials() +
    paper +
    sideElevation(x + w, y, h, exposed, gabled) +
    garden(x, grade, w, depth)
  for (const [i, level] of levels.entries()) {
    const top = y + i * h
    const tagY = top + 43
    const name = level?.name ?? (i ? 'Basement' : 'Roof')
    svg +=
      line(`M107 ${tagY}H114m5 0h6m5 0h6`, edge, 1.3) +
      `<circle cx="140" cy="${tagY}" r="2.6" fill="${edge}"/>` +
      `<text x="100" y="${tagY + 5}" text-anchor="end" fill="#4e6173" font-size="15">${escape(name.slice(0, 10))}</text>`
    const rooms = level?.rooms ?? [null]
    const span = (w - stair - 5) / rooms.length
    for (const [j, room] of rooms.entries()) {
      const width = span - 3
      const cell = h - 5
      const contents = room
        ? roomFittings(room, width, cell, i + 2 * j, options)
        : plantRoom(width, cell, !i, building.equipment, options.style)
      const label = room
        ? room.name[0].toUpperCase() + room.name.slice(1)
        : i
          ? 'Plant room'
          : 'Roof services'
      const labelLimit = Math.floor((width - 20) / 7)
      const roomLabel =
        labelLimit < 8
          ? ''
          : `<text x="12" y="19" fill="${room ? '#536a81' : '#394d63'}" font-size="12" font-weight="600">${escape(label.length > labelLimit ? label.slice(0, labelLimit - 1) + '…' : label)}</text>`
      const position = x + 5 + j * span
      svg +=
        (room ? `<g data-room="${room.id}"><title>${escape(room.name)}</title>` : '<g>') +
        group(
          position,
          top,
          rect(0, 0, width, cell, 'url(#section-wall)', 0, 'stroke="' + edge + '"') +
            rect(0, 0, 5, cell, '#d1dce3') +
            line(`M5 1h${width - 7}`, '#a9bacb', 0.8) +
            (room ? contents : `<g opacity=".84">${contents}</g>`) +
            roomLabel,
        ) +
        '</g>'
    }
    svg +=
      group(x + w - stair + 1, top, stairwell(stair - 6, h - 5, !i)) +
      rect(x, top + h - 5, w, 5, '#708399') +
      line(`M${x} ${top + h - 5}h${w}`, '#495e76', 1) +
      line(`M${x} ${top + h - 2}h${w}`, '#a8b8c8', 1.1)
  }
  for (const position of [x, x + w - stair - 3, x + w - 5])
    svg +=
      rect(position, y, 5, bottom - y, '#8799ab') + line(`M${position} ${y}v${bottom - y}`, ink, 1)
  svg += rect(x - 8, bottom, w + 16, 5, '#7b8b98') + rect(x - 15, bottom + 5, w + 30, 4, '#a8b4bc')
  svg +=
    building.roof === 'pitched' && !building.profile
      ? pitchedRoof(x, y, w, building.equipment.includes('solar'))
      : gabled
        ? gabledRoof(x, y, w, building.equipment.includes('solar'))
        : cap(building, x, y, w)
  return [1060, height, svg]
}
