import { visibleFragments } from './visibility14.js'
import { wallSurface, holesOf, roomContains, regionCells, profilePath } from './regions.js'
import { placeRoomLabel } from '../renderers/planLabels.js'
import { projectionCache, layers, withLayers } from './projection.js'
import { registerUnit, prepareParts } from '../renderers/unitParts.js'
import { wallGeometry } from '../renderers/walls.js'
import { painter } from '../renderers/painter.js'
import { inspect, editState, inspectionWork } from '../renderers/interior.js'
import { outline } from './apartment.js'
import { spin, edges, bounds2, rect2, mix, contains, dist, triangles, area } from './polygon.js'
import { prismSurfaces, roomColor, tintSide } from '../renderers/surfaces.js'
import { escape } from './model.js'
import { check, valid, styles } from './geometry.js'
import { overlays } from '../annotations/overlays.js'
import { drawing, resolveDrawing, roomMaterial } from '../styles/drawing.js'
const round = (n) => +n.toFixed(3)
const names = { wc: 'Guest WC', openKitchen: 'Open kitchen', accessibleBath: 'Accessible bath' }
export function unitScene(input) {
  return fromState(inspect(input))
}
function fromState(state, prior) {
  const { doc, registry } = state
  const local = inspectionWork(state).local
  const { levels: parts, counts } = prepareParts(doc, prior?.parts, local)
  const validation = {
    scope: local ? 'fixture' : 'unit',
    room: local?.room,
    fixturePairs: local?.pairs,
    anchorsChecked: 0,
  }
  let visibility, planWork
  const cache = new Map()
  // Painter faces are level-local. Translated page coordinates, labels, hit
  // targets and cross-level spacing are evaluated by each new projection.
  for (const [key, value] of prior?.cache ?? []) {
    const id = JSON.parse(key)[0]
    if (parts.has(id) && parts.get(id) === prior.parts.get(id)) cache.set(key, value)
    else if (parts.has(id) && value.snapshot)
      cache.set(key, { snapshot: value.snapshot, painted: value.painted, page: value.page })
  }
  // The last plan caches raw fragments by immutable room identity. Topology
  // edits invalidate the whole plan, including wall lines and opening swings.
  const info = { parts, cache, state, planMemo: local ? prior?.planMemo : undefined }
  const get = (id) => {
    check(registry.has(id), 'Unknown element ' + id)
    return registry.get(id)
  }
  const shape = (e) => {
    if (e.kind === 'fixture') return outline(e.data)
    if (e.kind === 'opening') return [e.data.start, e.data.end]
    if (e.kind === 'room') return e.data.polygon
    if (e.kind === 'attachment') return shape(get(e.parent))
    return rect2(
      ...bounds2(
        (e.level ? [e.level] : doc.levels).flatMap((l) => l.spaces.flatMap((s) => s.polygon)),
      ),
    )
  }
  function resolve(a) {
    const e = get(a.element),
      p = shape(e),
      [x, y, w, d] = bounds2(p),
      mode = a.mode ?? 'semantic'
    check(e.kind !== 'attachment', 'Invalid anchor host')
    const Z = e.level?.z ?? 0,
      z = Z + (e.data.z && e.kind === 'fixture' ? e.data.z : 0)
    const h = e.kind === 'fixture' ? e.data.height : (e.level?.height ?? 0)
    const fixture = e.kind === 'fixture',
      opening = e.kind === 'opening'
    const interior = () => {
      const c = [x + w / 2, y + d / 2]
      if (p.length < 3 || (e.kind === 'room' ? roomContains(e.data, c) : contains(p, c))) return c
      const t = (e.kind === 'room' ? regionCells(e.data) : triangles(p)).sort(
        (a, b) => Math.abs(area(b)) - Math.abs(area(a)),
      )[0]
      return [0, 1].map((i) => t.reduce((n, v) => n + v[i], 0) / t.length)
    }
    const placeFixture = (u, v, t) => {
      const [dx, dy] = spin([u - e.data.width / 2, v - e.data.depth / 2], e.data.rotation)
      return [e.data.x + dx, e.data.y + dy, z + t]
    }
    const center = interior()
    let q = [...center, z + (fixture ? h : 0)]
    if (mode === 'wall') {
      check(
        e.kind === 'room' && Number.isInteger(a.loop ?? 0) && (a.loop ?? 0) >= 0,
        'Invalid wall host',
      )
      const loop = a.loop ? e.data.holes?.[a.loop - 1] : (e.data.profile ?? p)
      check(loop, 'Unknown wall loop')
      const { point, normal } = wallSurface(loop, a.edge, a.u, a.v, h),
        offset = a.offset ?? 0
      check(Number.isFinite(offset), 'Invalid offset')
      const sign = a.loop ? -1 : 1
      return {
        id: e.id,
        mode,
        position: [
          point[0] + normal[0] * offset * sign,
          point[1] + normal[1] * offset * sign,
          point[2] + z,
        ],
      }
    }
    if (mode === 'semantic') {
      // A coarse host reference resolves to a point inside a concave room.
    } else if (mode === 'named') {
      const positions = {
        center: [0.5, 0.5, 0.5],
        'ceiling-center': [0.5, 0.5, 1],
        'floor-center': [0.5, 0.5, 0],
        'north-wall': [0.5, 0, 0.5],
        'east-wall': [1, 0.5, 0.5],
        'west-wall': [0, 0.5, 0.5],
        'south-wall': [0.5, 1, 0.5],
        landing: [0.5, 0.5, 0],
        entrance: [0.5, 1, 0],
      }
      check(Object.hasOwn(positions, a.name), 'Invalid named anchor')
      const [u, v, t] = positions[a.name]
      if (fixture) q = placeFixture(u * e.data.width, v * e.data.depth, t * h)
      else if (opening) {
        q = [...mix(p[0], p[1], u), z + t * h]
      } else {
        const direction = [u - 0.5, v - 0.5]
        // Intersect a cardinal ray with the actual polygon, not its bounding box.
        let position = center
        if (direction.some(Boolean)) {
          const [dx, dy] = direction
          let best = Infinity
          for (const [a, b] of [p, ...(e.kind === 'room' ? holesOf(e.data) : [])].flatMap(edges)) {
            const sx = b[0] - a[0],
              sy = b[1] - a[1],
              den = dx * sy - dy * sx
            if (Math.abs(den) < 1e-10) continue
            const ax = a[0] - center[0],
              ay = a[1] - center[1],
              k = (ax * sy - ay * sx) / den,
              j = (ax * dy - ay * dx) / den
            if (k >= -1e-8 && j >= -1e-8 && j <= 1 + 1e-8 && k < best) {
              best = k
              position = [center[0] + k * dx, center[1] + k * dy]
            }
          }
          check(Number.isFinite(best), 'Cannot resolve boundary anchor')
        }
        q = [...position, z + t * h]
      }
    } else {
      check(['local', 'surface', 'relative'].includes(mode), 'Invalid mode')
      const dims = fixture ? [e.data.width, e.data.depth, h] : [w, d, h]
      const values = mode === 'surface' ? [a.u, a.v, 1] : [a.x, a.y, a.z]
      check(
        values.every(
          (n, i) => Number.isFinite(n) && n >= 0 && n <= (mode === 'local' ? dims[i] : 1),
        ),
        'Anchor outside host',
      )
      const [u, v, t] = values.map((n, i) => (mode === 'local' ? n : n * dims[i]))
      const offset = mode === 'surface' ? (a.offset ?? 0) : 0
      check(Number.isFinite(offset), 'Invalid offset')
      if (fixture) q = placeFixture(u, v, t + offset)
      else if (opening) {
        check(mode === 'surface', 'Use semantic, named or surface placement on an opening')
        const sill = ['window', 'skylight'].includes(e.data.kind) ? 0.86 : 0,
          head = Math.min(
            h,
            ['window', 'skylight', 'balconyDoor'].includes(e.data.kind) ? 2.16 : 2.08,
          )
        const [a, b] = p,
          delta = dist(a, b)
        q = [
          a[0] + (b[0] - a[0]) * values[0] - ((b[1] - a[1]) * offset) / delta,
          a[1] + (b[1] - a[1]) * values[0] + ((b[0] - a[0]) * offset) / delta,
          z + sill + values[1] * Math.max(0, head - sill),
        ]
      } else q = [x + u, y + v, z + t + offset]
    }
    if (p.length > 2)
      check(e.kind === 'room' ? roomContains(e.data, q) : contains(p, q), 'Anchor outside polygon')
    return { id: e.id, mode, position: q }
  }
  for (const item of doc.overlays ?? [])
    if (['region', 'boundary', 'highlight', 'heatmap'].includes(item.type)) get(item.element)
  const refs = new Map()
  for (const a of doc.attachments) {
    const e = get(a.anchor.element)
    const cached = local && local.id !== a.anchor.element ? prior?.refs.get(a.id) : undefined
    if (!cached) validation.anchorsChecked++
    const { position } = cached ?? resolve(a.anchor)
    refs.set(a.id, { e, q: position, position, a })
  }
  Object.freeze(validation)
  Object.assign(info, { refs, get, shape })
  function project(options = {}) {
    const o = { view: 'floor', style: 'siteframe', zoom: 1, ...options }
    const profile = o.style === 'siteframe' ? undefined : resolveDrawing(o.style)
    if (profile) {
      o.style = profile
      o.prefix ??= 'unit'
      check(valid(o.prefix), 'Invalid drawing prefix')
    }
    check(Number.isFinite(o.rotation ?? 0), 'Invalid angle')
    check(['auto', 'low', 'full', 'off'].includes(o.walls ?? 'auto'), 'Invalid walls mode')
    check(['center', 'clear'].includes(o.labelPlacement ?? 'center'), 'Invalid label placement')
    return retained.project(o)
  }
  const retained = projectionCache(
    (o) => [
      o.view,
      o.style,
      o.prefix,
      o.floor,
      o.rotation ?? 0,
      o.walls ?? 'auto',
      o.furnished !== false,
      o.labels !== false,
      o.labelPlacement ?? 'center',
      Boolean(o.transparent),
      o.visibility === 'hide',
      o.hiddenSurfaces,
      registry.get(o.selected)?.kind === 'room' || registry.get(o.selected)?.kind === 'fixture'
        ? o.selected
        : null,
      o.route ?? [],
    ],
    (o) => {
      const plan = ['floor', 'plan'].includes(o.view),
        exploded = o.view === 'exploded',
        section = o.view === 'section'
      const pen = drawing(typeof o.style === 'object' ? o.style : null, o.prefix)
      check(
        (pen || styles.includes(o.style)) &&
          [plan, exploded, section, ['apartment', 'isometric', 'cutaway'].includes(o.view)].some(
            Boolean,
          ),
        'Unknown view or style',
      )
      check(['auto', 'low', 'full', 'off'].includes(o.walls ?? 'auto'), 'Invalid walls mode')
      const target = o.floor ?? doc.levels[0].id
      const levels =
        exploded || section
          ? [...doc.levels].sort((a, b) => b.z - a.z)
          : doc.levels.filter((l) => l.id === target)
      check(levels.length, 'Unknown floor')
      const all = levels.flatMap((l) => l.spaces.flatMap((s) => s.polygon))
      const [x0, y0] = bounds2(all),
        scale = plan ? 72 : 62
      const rot = o.rotation ?? 0
      check(Number.isFinite(rot), 'Invalid angle')
      const raw = ([a, b, z = 0]) => {
        const [x, y] = spin([a - x0, b - y0], rot)
        return plan ? [x, y] : section ? [x, -z] : [(x - y) * 0.8660254, (x + y) * 0.5 - z]
      }
      const [left, top, width, height] = bounds2(
        all.flatMap((q) => [raw(q), raw([...q, Math.max(...levels.map((l) => l.height))])]),
      )
      const stride = (height + 1.6) * scale,
        W = Math.ceil(width * scale + 130),
        H = Math.ceil(stride * levels.length + 75)
      const xyz = (l, p) => {
        const [x, y] = raw(p)
        return [
          round(65 + (x - left) * scale),
          round(65 + levels.indexOf(l) * stride + (y - top) * scale),
        ]
      }
      const work = {
        builtFaces: 0,
        reusedFaces: 0,
        depthTests: 0,
        reusedEdges: 0,
        splitGroups: 0,
        reusedGroups: 0,
        paintedFaces: 0,
        reusedPaint: 0,
        cachedLevels: 0,
      }
      const clipHidden = o.hiddenSurfaces && !plan
      const visibilityStats = clipHidden
        ? { input: 0, projected: 0, tests: 0, hidden: 0, fragments: 0 }
        : undefined
      const picks = [],
        faces = [],
        measure = !plan && !section && o.visibility === 'hide'
      const camera = ([x, y, z = 0]) => [...spin([x, y], rot), z]
      let surfaceRole = 'floor'
      const paint = (l, pts, c, stroke = '#8596a7', sw = 0.9, role = surfaceRole) => {
        if (measure && c !== 'none' && stroke !== 'transparent') {
          // Convex painter fragments can have more than four corners. A
          // concave slab needs ear clipping instead of a fan through a notch.
          const add = (p) => faces.push({ pts: p.map((q) => xyz(l, q)), points: p.map(camera) })
          if (pts.length > 3 && pts.every((q) => q[2] === pts[0][2]) && pts.length > 4) {
            for (const tri of triangles(pts.map(([x, y]) => [x, y])))
              add(tri.map((q) => [...q, pts[0][2]]))
          } else add(pts)
        }
        if (pen)
          return pen.face({
            points: pts.map((q) => xyz(l, q)),
            role,
            source: c,
            edge: stroke,
            width: sw,
          })
        return (
          '<polygon points="' +
          pts.map((q) => xyz(l, q)).join(' ') +
          '" fill="' +
          c +
          '" stroke="' +
          stroke +
          '" stroke-width="' +
          sw +
          '" stroke-linejoin="round"/>'
        )
      }
      const line = (l, a, b, c = '#738799', sw = 1) =>
        pen
          ? pen.line([xyz(l, a), xyz(l, b)], sw, sw >= 3 ? 'wall' : 'detail')
          : '<polyline points="' +
            xyz(l, a) +
            ' ' +
            xyz(l, b) +
            '" stroke="' +
            c +
            '" stroke-width="' +
            sw +
            '" fill="none"/>'
      const text = (x, y, s, size = 13, c = '#264059') =>
        '<text x="' +
        x +
        '" y="' +
        y +
        '" font-size="' +
        size +
        '" fill="' +
        (pen?.ink ?? c) +
        '" font-weight="600" text-anchor="middle">' +
        escape(s) +
        '</text>'
      const mesh = (l, p, z, h, c) => {
        const hi = p.map((q) => [...q, z + h])
        if (plan) return paint(l, p, c)
        let svg = ''
        for (const [a, b] of edges(p)) {
          const ax = raw(a)[0],
            bx = raw(b)[0]
          if (ax > bx)
            svg += paint(
              l,
              [
                [...a, z],
                [...b, z],
                [...b, z + h],
                [...a, z + h],
              ],
              tintSide(c, raw(a)[1] > raw(b)[1] ? 0.9 : 0.77),
            )
        }
        return svg + (section ? '' : paint(l, hi, c))
      }
      const depth = (p) => {
        const [x, y] = spin(p, rot)
        return section ? y : x + y
      }
      const bg = pen?.paper ?? '#fbfcfe'
      const fragments = [],
        roomLabels = []
      for (const l of levels) {
        // The painter uses local coordinates. Updating the height of a
        // level changes page placement but leaves the camera unchanged.
        const page = JSON.stringify([
          left,
          top,
          levels.indexOf(l) * stride,
          pen ? o.style : null,
          pen ? o.prefix : null,
        ])
        const key = JSON.stringify([
          l.id,
          rot,
          o.view,
          o.walls ?? 'auto',
          o.furnished !== false,
          x0,
          y0,
          clipHidden,
        ])
        const planKey =
          plan &&
          JSON.stringify([key, page, o.style, o.labels !== false, o.labelPlacement ?? 'center'])
        const previous = planKey && info.planMemo?.key === planKey ? info.planMemo : undefined
        const memo = plan ? { key: planKey, rooms: new WeakMap() } : undefined
        let reusedRooms = 0
        const record = plan ? undefined : cache.get(key)
        const cached = record?.ordered
        if (cached) work.cachedLevels++
        const painter3d = cached || plan ? null : painter(raw, rot, section, record?.snapshot, work)
        const prism = (id, p, z, height, color, alpha = 1) => {
          prismSurfaces(p, z, height, (face, kind) => {
            if (kind === 'top') {
              if (!section) painter3d.add(face, { id, c: color, alpha })
              return
            }
            const [a, b] = face.map((q) => q.slice(0, 2))
            if (raw(a)[0] <= raw(b)[0] + 1e-8) return
            const c = tintSide(color, raw(a)[1] > raw(b)[1] ? 0.92 : 0.79)
            painter3d.add(face, { id, c, alpha })
          })
        }
        let base = [],
          labels = [],
          front = '',
          objects = []
        const add = (p, s, item) =>
          objects.push([
            depth(p),
            s,
            plan ? { id: item.id, p: outline(item).map((q) => xyz(l, q)) } : undefined,
          ])
        const tag = (id, s) =>
          '<g data-element="' + id + '"><title>' + escape(id) + '</title>' + s + '</g>'
        for (const r of l.spaces) {
          const selected =
            plan && (o.selected === r.id || registry.get(o.selected)?.parent === r.id)
              ? o.selected
              : undefined
          const routed = !!o.route?.includes(r.id)
          const saved = previous?.rooms.get(r)
          if (saved && saved.selected === selected && saved.routed === routed) {
            reusedRooms++
            memo.rooms.set(r, saved)
            base.push(saved.slab)
            for (const entry of saved.objects) objects.push(entry)
            if (saved.text) labels.push(saved.text)
            if (saved.label) roomLabels.push(saved.label)
            continue
          }
          const start = objects.length,
            at = labels.length,
            slot = roomLabels.length
          const p = r.polygon,
            [x, y, rw, rd] = bounds2(p)
          const center = resolve({ element: r.id }).position
          const [u, v] = xyz(l, [center[0], center[1]])
          const fill = routed ? '#a6ded4' : r.id === o.selected ? '#bddafc' : roomColor(r.kind)
          surfaceRole = routed || r.id === o.selected ? 'accent' : roomMaterial(r.kind)
          const special = r.profile || r.holes?.length
          let slab
          if (clipHidden) {
            if (!cached) for (const poly of regionCells(r)) prism(r.id, poly, -0.18, 0.18, fill)
            slab = ''
          } else if (plan && special) {
            const d = [r.profile ?? p, ...(r.holes ?? [])]
              .map((h) => profilePath(h, (q) => xyz(l, q), scale))
              .join('')
            slab = pen
              ? pen.face({ path: d, source: fill, role: surfaceRole })
              : '<path d="' +
                d +
                '" fill="' +
                fill +
                '" fill-rule="evenodd" stroke="#8596a7" stroke-width=".9"/>'
          } else if (r.holes?.length) {
            slab = regionCells(r)
              .map((q) =>
                section
                  ? ''
                  : paint(
                      l,
                      q.map((a) => [...a, 0]),
                      fill,
                      fill,
                    ),
              )
              .join('')
          } else slab = mesh(l, p, -0.18, 0.18, fill)
          if (!clipHidden && !special && !section && !pen?.sparse) {
            for (let j = 1; j < Math.min(32, rd / 0.24); j++) {
              const yy = y + j * 0.24,
                intersections = []
              for (const [a, b] of edges(p))
                if (a[1] > yy !== b[1] > yy)
                  intersections.push(a[0] + ((b[0] - a[0]) * (yy - a[1])) / (b[1] - a[1]))
              intersections.sort((a, b) => a - b)
              for (let k = 0; k + 1 < intersections.length; k += 2)
                slab += line(
                  l,
                  [intersections[k], yy],
                  [intersections[k + 1], yy],
                  tintSide(fill, 0.92),
                  0.55,
                )
            }
          }
          if (
            !clipHidden &&
            !special &&
            !section &&
            ['kitchen', 'bathroom', 'wc', 'shower'].includes(r.kind) &&
            p.length === 4 &&
            !pen?.sparse
          ) {
            for (let j = 1; j < Math.min(32, rw / 0.48); j++) {
              const xx = x + j * 0.48
              if (contains(p, [xx, y]) && contains(p, [xx, y + rd]))
                slab += line(l, [xx, y], [xx, y + rd], tintSide(fill, 0.9), 0.55)
            }
          }
          base.push(tag(r.id, slab))
          if (plan && o.labels !== false) {
            const name = r.name ?? names[r.kind] ?? r.kind[0].toUpperCase() + r.kind.slice(1)
            if (special || o.labelPlacement === 'clear') {
              const place = placeRoomLabel(r, name, l, (q) => xyz(l, q), o.furnished !== false)
              if (place) {
                const { size, box } = place,
                  [a, b, c, d] = box
                roomLabels.push(Object.freeze({ id: r.id, box: Object.freeze(box), size }))
                labels.push(
                  '<g pointer-events="none"><rect x="' +
                    a +
                    '" y="' +
                    b +
                    '" width="' +
                    (c - a) +
                    '" height="' +
                    (d - b) +
                    '" rx="6" fill="' +
                    (pen?.paper ?? '#ffffff') +
                    '" opacity=".92"/>' +
                    text((a + c) / 2, (b + d) / 2 + size * 0.33, name, size) +
                    '</g>',
                )
              } else roomLabels.push(Object.freeze({ id: r.id }))
            } else {
              const len = Math.min(rw * scale - 4, name.length * 7 + 18)
              if (len > 32)
                labels.push(
                  '<g pointer-events="none"><rect x="' +
                    (u - len / 2) +
                    '" y="' +
                    (v - 12) +
                    '" width="' +
                    len +
                    '" height="23" rx="5" fill="' +
                    (pen?.paper ?? '#ffffff') +
                    '" opacity=".90"/>' +
                    text(u, v + 4, name, Math.min(13, len / (name.length * 0.62))) +
                    '</g>',
                )
            }
          }
          if (o.furnished !== false)
            for (const item of r.items ?? []) {
              let s = ''
              surfaceRole = 'fixture'
              if (pen && !section && !clipHidden && !special && item.z < 0.05) {
                const q = outline(item).map(([x, y]) => [x + 0.055, y + 0.045])
                if (q.every((t) => contains(p, t))) {
                  const shade = pen.shade(
                    q.map((t) => xyz(l, t)),
                    0.19,
                  )
                  if (shade) base[base.length - 1] += shade
                }
              }
              if (!cached) {
                const source = parts.get(l.id).fixtures.get(item.id)
                if (plan)
                  for (const [footprint, , , c] of source.prisms) s += paint(l, footprint, c)
                else
                  painter3d.batch(source, () => {
                    for (const args of source.prisms) prism(item.id, ...args)
                  })
              }
              if (plan && (item.kind === 'plant' || item.kind === 'planter')) {
                for (let i = 0; i < 7; i++) {
                  const [cx, cy] = xyz(l, [
                    item.x + Math.sin(i * 2) * 0.13,
                    item.y + Math.cos(i * 2) * 0.12,
                    item.z + item.height * 0.76 + i * 0.03,
                  ])
                  s +=
                    '<circle cx="' +
                    cx +
                    '" cy="' +
                    cy +
                    '" r="7" fill="' +
                    (pen ? pen.fill('leaf', '#659980') : i % 2 ? '#659980' : '#8ab694') +
                    '"/>'
                }
              }
              if (item.id === o.selected)
                s += paint(
                  l,
                  outline(item).map((p) => [...p, item.z + item.height]),
                  'none',
                  '#1661ee',
                  3,
                )
              if (s) add([item.x, item.y], tag(item.id, s), item)
            }
          if (plan)
            memo.rooms.set(r, {
              selected,
              routed,
              slab: base.at(-1),
              objects: objects.slice(start),
              text: labels[at],
              label: roomLabels[slot],
            })
        }
        if (previous) front = previous.front
        if (!previous && !cached && (plan || o.walls !== 'off'))
          for (const wall of parts.get(l.id).walls) {
            const seg = wall.seg
            if (plan) {
              if (!seg.op || seg.op.kind === 'divider')
                front += line(
                  l,
                  seg.a,
                  seg.b,
                  seg.room.kind === 'balcony' ? '#729692' : '#445971',
                  seg.room.kind === 'balcony' ? 3 : 7,
                )
            } else
              painter3d.batch(wall, () =>
                wallGeometry(seg, l, raw, o, (...args) =>
                  prism(seg.op?.id ?? seg.room.id, ...args),
                ),
              )
          }
        if (!plan) {
          let id = null,
            group = ''
          const ordered = cached ?? painter3d.ordered()
          let visible = ordered
          if (clipHidden) {
            const { fragments, stats } = visibleFragments(
              ordered.map(({ p, tag }) => ({ p, tag, opacity: tag.alpha })),
              { rotation: rot, view: section ? 'section' : 'isometric' },
            )
            visible = fragments
            for (const k of Object.keys(stats)) visibilityStats[k] += stats[k]
          }
          const painted = new Map()
          for (const surface of visible) {
            const { p, tag: meta } = surface
            if (id !== meta.id) {
              if (group) base.push(tag(id, group))
              group = ''
              id = meta.id
            }
            // Hidden-anchor mode also builds an occlusion index as it paints.
            // Do not skip those side effects when replaying serialized faces.
            const old = measure || record?.page !== page ? undefined : record.painted?.get(surface)
            if (old) {
              picks.push(old.pick)
              group += old.svg
              painted.set(surface, old)
              work.reusedPaint++
              continue
            }
            const pick = { id: meta.id, p: p.map((q) => xyz(l, q)) }
            picks.push(pick)
            work.paintedFaces++
            const fill = meta.c
            // Never ink new edges introduced by partition planes.
            const split = p !== meta.original
            const host = registry.get(id)
            const material =
              host?.kind === 'fixture'
                ? 'fixture'
                : meta.alpha < 1
                  ? 'glass'
                  : p.every((pt) => pt[2] === 0)
                    ? roomMaterial(host?.data?.kind)
                    : 'wall'
            let shape = paint(
              l,
              p,
              fill,
              meta.alpha < 1 ? 'transparent' : split ? fill : '#8499ab',
              split ? 0.75 : 0.68,
              material,
            )
            if (!clipHidden && (split || meta.alpha < 1)) {
              const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
              const within = (a, b, q) => Math.abs(len(a, q) + len(q, b) - len(a, b)) < 0.000001
              for (const [u, v] of edges(p)) {
                if (edges(meta.original).some(([a, b]) => within(a, b, u) && within(a, b, v)))
                  shape += line(l, u, v, '#8499ab', 0.68)
              }
            }
            const svg =
              meta.alpha === 1 ? shape : '<g opacity="' + meta.alpha + '">' + shape + '</g>'
            group += svg
            if (!clipHidden) painted.set(surface, { pick, svg })
          }
          if (ordered.length <= 3500) {
            if (!cache.has(key) && cache.size >= 4) cache.delete(cache.keys().next().value)
            cache.set(key, {
              ordered,
              painted,
              page,
              snapshot: cached ? record.snapshot : painter3d.snapshot(),
            })
          } else cache.delete(key)
          if (group) base.push(tag(id, group))
        }
        if (plan && !previous)
          for (const op of l.openings) {
            const { start: a, end: b } = op,
              win = ['window', 'skylight', 'balconyDoor'].includes(op.kind)
            let s = ''
            if (plan) {
              s += line(l, a, b, win ? '#74b8cd' : '#c8d6e0', win ? 4 : 1.5)
              if (['door', 'entrance', 'balconyDoor'].includes(op.kind)) {
                const [p, q] = op.hinge === 'right' ? [b, a] : [a, b],
                  k = op.swing === 'out' ? -1 : 1
                const target = [p[0] - (q[1] - p[1]) * k, p[1] + (q[0] - p[0]) * k]
                s +=
                  line(l, p, target, '#385373', 2) +
                  '<path d="M' +
                  xyz(l, q) +
                  ' A' +
                  dist(p, q) * scale +
                  ' ' +
                  dist(p, q) * scale +
                  ' 0 0 ' +
                  (k > 0 ? 1 : 0) +
                  ' ' +
                  xyz(l, target) +
                  '" fill="none" stroke="' +
                  (pen?.ink ?? '#98a6b1') +
                  '"/>'
              }
            }
            front += tag(op.id, s)
          }
        if (plan) {
          memo.front = front
          info.planMemo = memo
          planWork = Object.freeze({
            reusedRooms,
            builtRooms: l.spaces.length - reusedRooms,
            reusedWalls: !!previous,
          })
        }
        fragments.push(text(W / 2, 36 + levels.indexOf(l) * stride, l.name, 16))
        for (const part of base) fragments.push(part)
        for (const [, part, pick] of objects.sort((a, b) => a[0] - b[0])) {
          fragments.push(part)
          if (pick) picks.push(pick)
        }
        if (front) fragments.push(front)
        for (const label of labels) fragments.push(label)
      }
      if (!plan) visibility = Object.freeze(work)
      const point = (e, q) =>
        e.level && !levels.includes(e.level)
          ? null
          : xyz(e.level ?? levels[0], [q[0], q[1], q[2] - (e.level?.z ?? 0)])
      const polygon = (e) =>
        e.level && !levels.includes(e.level)
          ? []
          : shape(e).map((q) => xyz(e.level ?? levels[0], q))
      if (!o.transparent && pen?.paperGrid) fragments.unshift(pen.paperGrid)
      if (plan && ['blueprint', 'technical'].includes(pen?.mode)) {
        const y = H - 62
        fragments.push(
          '<path d="M65 ' +
            y +
            'h' +
            scale +
            'm0 -6v12m-' +
            scale +
            ' -12v12" fill="none" stroke="' +
            pen.ink +
            '" stroke-width="2"/>' +
            text(65 + scale / 2, y + 21, '1 m', 13, '#c7e4ff'),
        )
      }
      const head =
        '<svg xmlns="http://www.w3.org/2000/svg" width="' +
        W +
        '" height="' +
        H +
        '" viewBox="0 0 ' +
        W +
        ' ' +
        H +
        '" role="group" aria-label="' +
        escape(doc.name) +
        '"><title>' +
        escape(doc.name) +
        '</title>'
      const paper = o.transparent ? '' : '<rect width="100%" height="100%" fill="' + bg + '"/>'
      if (paper) fragments.unshift(paper)
      if (visibilityStats) Object.freeze(visibilityStats)
      if (pen?.defs) fragments.unshift(pen.defs)
      const base = fragments.join('')
      const partsForDOM = Object.freeze(fragments)
      Object.freeze(roomLabels)
      return (presentation) => {
        const polygons = (e) => [
          polygon(e),
          ...(e.kind === 'room' && levels.includes(e.level)
            ? holesOf(e.data).map((p) => p.map((q) => xyz(e.level, q)))
            : []),
        ]
        const marks = overlays(
          { doc, get },
          refs,
          {
            w: W,
            h: H,
            point,
            polygon,
            polygons,
            faces,
            roomLabels,
            tx: 0,
            ty: 0,
            depthOf: (ref) =>
              camera([ref.q[0], ref.q[1], ref.q[2] - (ref.e.level?.z ?? 0)]).reduce(
                (a, b) => a + b,
                0,
              ),
          },
          presentation,
        )
        const hit = (x, y) => {
          for (const m of [...marks.hits].reverse())
            if (
              m.box
                ? x >= m.box[0] && y >= m.box[1] && x <= m.box[2] && y <= m.box[3]
                : Math.hypot(m.x - x, m.y - y) <= m.radius
            )
              return { attachments: [...m.ids] }
          for (let i = picks.length - 1; i >= 0; i--)
            if (contains(picks[i].p, [x, y])) return { element: picks[i].id }
          for (const e of [...registry.values()].reverse())
            if (
              e.kind === 'room' &&
              contains(polygon(e), [x, y]) &&
              !polygons(e)
                .slice(1)
                .some((h) => contains(h, [x, y]))
            )
              return { element: e.id }
          return null
        }
        const unproject = (id, x, y, z = 0) => {
          const l = get(id).level
          check(l && levels.includes(l), 'Invisible level')
          const a = (x - 65) / scale + left,
            b = (y - 65 - levels.indexOf(l) * stride) / scale + top
          check(!section, 'Section lacks depth')
          const [u, v] = spin(
            plan ? [a, b] : [b + z + a / Math.sqrt(3), b + z - a / Math.sqrt(3)],
            -rot,
          )
          return [u + x0, v + y0]
        }
        return withLayers(
          {
            w: W,
            h: H,
            visibilityStats,
            point: (a) => point(get(a.element), resolve(a).position),
            polygon: (id) => polygon(get(id)),
            polygons: (id) => polygons(get(id)),
            hit,
            clusters: marks.hits,
            roomLabels,
            unproject,
          },
          layers(head, base, marks, partsForDOM),
        )
      }
    },
  )
  function inspectRemoval(id) {
    get(id)
    const ids = new Set([id])
    for (const e of registry.values()) if (ids.has(e.parent)) ids.add(e.id)
    const items = doc.attachments.filter((a) => ids.has(a.anchor.element))
    return {
      element: id,
      descendants: ids.size - 1 - items.length,
      attachments: items.map((a) => a.id),
      objects: items.map((a) => a.object),
      hasDependencies: items.length > 0,
    }
  }
  function relocate(patch) {
    const next = structuredClone(doc)
    for (const [id, a] of Object.entries(patch)) {
      const ref = next.attachments.find((r) => r.id === id)
      check(ref, 'Unknown attachment')
      ref.anchor = a
    }
    return unitScene(next)
  }
  return registerUnit(
    {
      project,
      workStats: () => ({ validation, visibility, plan: planWork }),
      retention: () => counts,
      projectionStats: retained.stats,
      render: (o) => project(o).svg,
      document: () => structuredClone(doc),
      resolve,
      inspectRemoval,
      relocate,
      move: (id, a) => relocate({ [id]: a }),
      attach: (a) => unitScene({ ...doc, attachments: [...doc.attachments, a] }),
      edit: (cmd) => fromState(editState(state, cmd), info),
      route: state.route,
      summary: () =>
        structuredClone({ walls: state.walls, warnings: state.warnings, area: state.area }),
      elements: () => [...registry.values()].map(({ id, kind, parent }) => ({ id, kind, parent })),
    },
    info,
  )
}
