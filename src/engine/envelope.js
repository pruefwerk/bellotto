import { resolveDrawing, drawing } from '../styles/drawing.js'
import { facadePanels } from '../renderers/facade.js'
import { equipmentSVG } from '../renderers/equipment.js'
import { block, site, compile, check, valid } from './geometry.js'
import { unionWings, paintOrder } from './solid.js'
import { inspectSolid, architecturalEdges, roofNetwork } from './boundary.js'
import { spin, bounds2 } from './polygon.js'
import { escape } from './model.js'

const colors = {
  slate: ['#466585', '#7596b6', '#f3f5f6', '#b6c8d8', '#6386a1', '#243f58', '#dce7ef', '#a5baca'],
  tile: ['#a54b37', '#de8866', '#fcf5e8', '#ddccbc', '#608285', '#443e3d', '#ecd7be', '#c9a790'],
  graphite: [
    '#424c53',
    '#78858e',
    '#f4f3ef',
    '#c9cdd0',
    '#7e8d95',
    '#242d33',
    '#d9ddde',
    '#aeb7bd',
  ],
  ink: ['#dae6ef', '#f2f6fa', '#ffffff', '#eef4f7', '#c8dce8', '#1f4564', '#ffffff', '#8daac0'],
}
export const junctions = ['cross', 'offset', 'court', 'atrium', 'sawtooth', 'polygon']
export function junction(name = 'cross') {
  check(junctions.includes(name), 'Unknown junction')
  const b = block('house', 'rectangle', {
    name: 'Garden House',
    roof: 'gabled',
    floors: 3,
    pitch: 34,
  })
  const wing = (
    id,
    x,
    y,
    width,
    depth,
    roofAxis = 'x',
    roof = 'gabled',
    floors = 3,
    pitch = 34,
  ) => ({
    ...block(id, 'rectangle', { roof, floors, pitch, roofAxis }).wings[0],
    id,
    x,
    y,
    width,
    depth,
  })
  const main = wing('main', 0, 0, 28, 12)
  switch (name) {
    case 'cross':
      b.wings = [main, wing('south', 8, -5, 12, 24, 'y')]
      break
    case 'offset':
      b.wings = [
        main,
        wing('west', 0, 4, 10, 16, 'y', 'gabled', 3, 29),
        wing('east', 20, 8, 8, 15, 'y', 'gabled', 2),
      ]
      break
    case 'court':
      b.wings = [
        wing('main', 0, 0, 32, 8),
        wing('west', 0, 0, 8, 26, 'y'),
        wing('east', 24, 0, 8, 26, 'y'),
        wing('south', 0, 18, 32, 8),
      ]
      break
    case 'atrium':
      b.wings = [
        wing('podium', 0, 0, 30, 20, 'x', 'flat', 2),
        { ...wing('tower', 5, 4, 15, 12, 'y', 'pitched', 3), z: 6 },
        wing('annex', 20, 4, 10, 12, 'x', 'shed', 3, 18),
      ]
      break
    case 'sawtooth':
      b.wings = [
        wing('workshop', 0, 0, 30, 20, 'x', 'sawtooth', 2, 27),
        wing('office', 20, 6, 16, 10, 'y', 'flat', 3),
      ]
      break
    case 'polygon':
      b.wings = [
        {
          ...wing('main', 0, 0, 28, 18, 'x', 'pitched'),
          footprint: [
            [4, 0],
            [22, 0],
            [28, 6],
            [28, 13],
            [22, 18],
            [16, 18],
            [16, 12],
            [0, 12],
            [0, 4],
          ],
        },
      ]
      break
  }
  return b
}
const round = (x) => +x.toFixed(4)
const dot = (a, b) => a.reduce((s, n, i) => s + n * b[i], 0)
const plus = (p, d) => p.map((x, i) => x + d[i])
const delta = (a, b) => a.map((x, i) => x - b[i])
// Clip all decorations to each painter fragment. Reuse coordinates on the
// source surface so a window or a standing seam does not restart at a BSP cut.
export function renderEnvelope(
  input,
  {
    view = 'isometric',
    rotation = 0,
    style,
    transparent = false,
    palette = 'slate',
    showEdges = true,
    facade = true,
    prefix = 'house',
  } = {},
) {
  check(
    valid(prefix) &&
      Object.hasOwn(colors, palette) &&
      Number.isFinite(rotation) &&
      ['isometric', 'plan', 'elevation'].includes(view),
    'Invalid envelope view',
  )
  const b = compile(site([input])).doc.buildings[0]
  check(b.wings.length <= 32, 'Envelope wing budget exceeded')
  const fs = unionWings(b),
    report = inspectSolid(fs),
    runs = roofNetwork(fs)
  const profile = style === undefined ? null : resolveDrawing(style)
  check(style === undefined || profile, 'Unknown illustration style')
  const pen = drawing(profile, prefix),
    p = profile?.palette
  const [dark, light, sun, shade, glass, ink, trim, joint] = pen
    ? [
        p.roof ?? p.paper,
        p.roof ?? p.paper,
        p.wall ?? p.paper,
        p.shadow ?? p.paper,
        p.glass ?? p.paper,
        p.ink,
        p.paper,
        p.ink,
      ]
    : colors[palette]
  const plan = view === 'plan',
    front = view === 'elevation'
  const dir = plan ? [0, 0, 1] : [...spin(front ? [0, 1] : [1, 1], -rotation), front ? 0 : 1]
  const center = [b.x, b.y, 0]
  const point = (p) => {
    const [x, y, z] = delta(p, center),
      [u, v] = spin([x, y], rotation)
    return (plan ? [u, v] : front ? [u, -z] : [(u - v) * Math.sqrt(0.75), (u + v) / 2 - z]).map(
      (x) => round(x * 28),
    )
  }
  const indexed = fs.map((f, i) => ({ ...f, owner: i }))
  const visible = paintOrder(
    indexed.filter((f) => dot(f.normal, dir) > 1e-7),
    dir,
  )
  const pts = fs.flatMap((f) => f.p.map(point)),
    [x, y, width, height] = bounds2(pts)
  const w = Math.ceil(width + 96),
    h = Math.ceil(height + 96)
  const perFace = fs.map(() => [])
  for (const e of architecturalEdges(fs)) for (const i of e.faces) perFace[i].push(e)
  let defs = '',
    body = '',
    serial = 0
  const patternIds = new Map()
  function wallArt(f) {
    const [nx, ny] = f.normal
    const u = [-ny, nx, 0],
      v = [0, 0, 1],
      offset = f.k - dot(f.normal, center)
    const origin = plus(
        center,
        f.normal.map((t) => t * offset),
      ),
      a = point(origin)
    const mat = [...delta(point(plus(origin, u)), a), ...delta(point(plus(origin, v)), a), ...a]
      .map(round)
      .join(' ')
    const wing = b.wings.find((w) => w.id === fs[f.owner].owner)
    const key = mat + '|' + wing.id
    if (patternIds.has(key)) return patternIds.get(key)
    const id = prefix + '-front-' + patternIds.size
    patternIds.set(key, id)
    // Reassemble the exposed stretches of each facade at window height.
    const polygons = [],
      border = []
    const local = (p) => [dot(delta(p, origin), u), p[2]]
    for (const [i, g] of fs.entries()) {
      if (
        g.owner !== wing.id ||
        g.tag !== 'wall' ||
        dot(g.normal, f.normal) < 0.999999999 ||
        Math.abs(g.k - f.k) > 0.000001
      )
        continue
      polygons.push(g.p.map(local))
      for (const e of perFace[i]) border.push([local(e.a), local(e.b)])
    }
    const [minX, minZ, width, height] = bounds2(polygons.flat())
    let art = ''
    const span = (z) => {
      const all = []
      for (const p of polygons) {
        const hits = []
        for (let i = 0; i < p.length; i++) {
          const [x, y] = p[i],
            [r, s] = p[(i + 1) % p.length]
          if (y > z !== s > z) hits.push(x + ((z - y) * (r - x)) / (s - y))
        }
        if (hits.length > 1) all.push([Math.min(...hits), Math.max(...hits)])
      }
      const ranges = []
      for (const [l, r] of all.sort((a, b) => a[0] - b[0])) {
        if (ranges.length && l < ranges.at(-1)[1] + 0.00001)
          ranges.at(-1)[1] = Math.max(r, ranges.at(-1)[1])
        else ranges.push([l, r])
      }
      return ranges
    }
    const cuts = (cx, y, h) =>
      border.some(([[x1, y1], [x2, y2]]) => {
        if (Math.min(y1, y2) > h || Math.max(y1, y2) < y) return false
        const x = (t) => x1 + Math.max(0, Math.min(1, (t - y1) / (y2 - y1))) * (x2 - x1)
        const [l, r] = y1 === y2 ? [x1, x2] : [x(y), x(h)]
        return Math.min(l, r) < cx + 0.94 && Math.max(l, r) > cx - 0.94
      })
    let elevation = wing.z
    for (const [i, level] of wing.model.floors.entries()) {
      const z = elevation,
        h = level.height ?? 3,
        k = h / 3
      elevation += h
      art +=
        '<rect x="' +
        (minX - 1) +
        '" width="' +
        (width + 2) +
        '" y="' +
        z +
        '" height="' +
        (i ? 0.066 : 0.29) +
        '" fill="' +
        joint +
        '"/>'
      for (const [left, right] of span(z + 1.54 * k)) {
        const count = Math.min(80, Math.floor((right - left) / 2.54))
        for (let j = 0; j < count; j++) {
          const x = left + ((right - left) * (j + 0.5)) / count
          if (cuts(x, z + 0.55 * k, z + 2.55 * k)) continue
          const door =
            i === 0 && j === Math.floor(count / 2) && count >= 3 && ny > 0.9 && Math.abs(z) < 0.01
          const sill = door ? 0.03 : 0.76
          art += '<g transform="translate(' + round(x) + ' ' + z + ') scale(1 ' + k + ')">'
          art +=
            '<rect x="-.74" y="' +
            sill +
            '" width="1.48" height="' +
            (2.42 - sill) +
            '" fill="' +
            trim +
            '" stroke="' +
            ink +
            '" stroke-width=".046"/>'
          art +=
            '<rect x="-.64" y="' +
            (sill + 0.09) +
            '" width="1.28" height="' +
            (2.23 - sill) +
            '" fill="' +
            glass +
            '"/>'
          art +=
            '<path d="M-.64 ' +
            (sill + 0.09) +
            'V2.32H.64" stroke="' +
            ink +
            '" stroke-width=".092" fill="none"/>'
          art +=
            '<path d="M-.59 ' +
            (sill + 0.13) +
            'L.63 2.26V' +
            (sill + 0.13) +
            'Z" fill="white" opacity=".19"/>'
          art +=
            '<path d="M0 ' +
            (sill + 0.08) +
            'V2.33M-.64 1.94H.64" stroke="' +
            sun +
            '" stroke-width=".055"/>'
          art += door
            ? '<path d="M-1 2.53H1" stroke="' +
              ink +
              '" stroke-width=".16"/><circle cx=".15" cy="1" r=".06" fill="' +
              sun +
              '"/>'
            : '<path d="M-.83 .71H.83" stroke="' + ink + '" stroke-width=".08"/>'
          art += '</g>'
        }
      }
    }
    defs += '<g id="' + id + '" transform="matrix(' + mat + ')">' + art + '</g>'
    return id
  }
  function texture(f) {
    const [nx, ny, nz] = f.normal
    const n = Math.hypot(nx, ny)
    const u = n > 1e-7 ? [-ny / n, nx / n, 0] : [1, 0, 0]
    const v = n > 1e-7 ? [(-nx * nz) / n, (-ny * nz) / n, n] : [0, 1, 0]
    const offset = f.k - dot(f.normal, center)
    const origin = plus(
        center,
        f.normal.map((t) => t * offset),
      ),
      a = point(origin)
    const mat = [...delta(point(plus(origin, u)), a), ...delta(point(plus(origin, v)), a), ...a]
      .map(round)
      .join(' ')
    const wing = b.wings.find((w) => w.id === fs[f.owner].owner)
    const key = mat + '|' + wing.id
    if (patternIds.has(key)) return patternIds.get(key)
    const id = prefix + '-surface-' + patternIds.size
    patternIds.set(key, id)
    const pattern =
      '<path d="M.03 0V2" stroke="' +
      ink +
      '" opacity=".27" stroke-width=".023"/><path d="M.067 0V2" stroke="white" opacity=".32" stroke-width=".022"/>'
    defs +=
      '<pattern id="' +
      id +
      '" width=".56" height="2" patternUnits="userSpaceOnUse" patternTransform="matrix(' +
      mat +
      ')">' +
      pattern +
      '</pattern>'
    return id
  }
  for (const f of visible) {
    const n = f.normal,
      [u, v] = spin(n, rotation),
      roof = f.tag === 'roof'
    const color = roof ? (u - v > 0.01 ? dark : light) : u > v ? shade : sun
    const px = f.p.map(point).join(' '),
      id = prefix + '-f' + serial++
    const fill = !pen && facade && roof && texture(f)
    if (pen)
      body += pen.face({
        points: f.p.map(point),
        role: roof ? 'roof' : u > v ? 'shadow' : 'wall',
        source: color,
        edge: 'none',
      })
    else
      body +=
        '<polygon points="' +
        px +
        '" fill="' +
        color +
        '" stroke="' +
        color +
        '" stroke-width="1" stroke-linejoin="round"/>'
    if (fill) body += '<polygon points="' + px + '" fill="url(#' + fill + ')"/>'
    if (roof && facade)
      body += equipmentSVG(
        b,
        b.wings.find((w) => w.id === fs[f.owner].owner),
        f,
        point,
        1.4,
        undefined,
        pen,
      )
    if (!perFace[f.owner].length && (roof || !facade)) continue
    defs += '<clipPath id="' + id + '"><polygon points="' + px + '"/></clipPath>'
    body += '<g clip-path="url(#' + id + ')" stroke-linecap="round">'
    if (facade && !roof) {
      const wing = b.wings.find((w) => w.id === fs[f.owner].owner)
      if (wing.facadeOpenings)
        facadePanels(b, wing, f, (p, col) => {
          body += pen
            ? pen.face({
                points: p.map(point),
                role: 'glass',
                source: col,
                edge: 'none',
                attrs: ' data-part="facade"',
              })
            : '<polygon data-part="facade" points="' +
              p.map(point).join(' ') +
              '" fill="' +
              col +
              '"/>'
        })
      else if (f.tag !== 'reveal') body += '<use href="#' + wallArt(f) + '"/>'
    }
    for (const e of perFace[f.owner]) {
      const accent =
        !pen &&
        showEdges &&
        { ridge: '#008880', valley: '#dd5627', hip: '#008880', abutment: '#975baf' }[e.kind]
      const a = point(e.a),
        b = point(e.b)
      const size = accent ? 6 : e.kind === 'eave' ? 4 : 2.7
      body +=
        '<path data-edge="' +
        e.kind +
        '" d="M' +
        a +
        'L' +
        b +
        '" stroke="' +
        (accent || ink) +
        '" stroke-width="' +
        size +
        '"/>'
    }
    body += '</g>'
  }
  const desc =
    escape(b.name) +
    ' · ' +
    view +
    ' · ' +
    b.wings.length +
    ' wings · ' +
    runs.filter((r) => r.kind === 'valley').length +
    ' valleys'
  const background =
    pen && !transparent && pen.mode && pen.mode !== 'storybook' && pen.mode !== 'ink'
      ? '<rect width="100%" height="100%" fill="' + pen.paper + '"/>' + pen.paperGrid
      : ''
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    w +
    '" height="' +
    h +
    '" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '" role="img" aria-label="' +
    desc +
    '"><title>' +
    desc +
    '</title>' +
    (pen?.defs ?? '') +
    background +
    '<defs>' +
    defs +
    '</defs><g transform="translate(' +
    round(48 - x) +
    ' ' +
    round(48 - y) +
    ')">' +
    body +
    '</g></svg>'
  return { svg, w, h, runs, report }
}
