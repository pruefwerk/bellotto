import { transformLoop, profileGeometry, circleProfile } from './regions.js'
import { arcPoints } from './author.js'
import { importPlan } from '../renderers/interior.js'
import { unitScene } from './unit.js'
import { ring, bounds2, spin, dist } from './polygon.js'
import { check, valid } from './geometry.js'
import { rooms } from './apartment.js'

// ASCII exchange of closed plan regions. Never silently flatten a curve.
export function readDXF(
  text,
  { scale, layer, tolerance = 0.00001, curveError, nativeCurves = false } = {},
) {
  check(
    typeof text === 'string' &&
      text.length <= 8_000_000 &&
      Number.isFinite(tolerance) &&
      tolerance > 0,
    'Invalid drawing',
  )
  const curves = nativeCurves || curveError !== undefined
  check(
    curveError === undefined || (Number.isFinite(curveError) && curveError > 0),
    'Expected positive curve error in metres',
  )
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((x) => x.trim())
  check(lines.length % 2 === 0, 'Incomplete DXF pair')
  let unit,
    entities = false,
    entity = null
  const records = []
  for (let i = 0; i < lines.length; i += 2) {
    const k = Number(lines[i]),
      v = lines[i + 1]
    if (k === 9 && v === '$INSUNITS' && lines[i + 2] === '70') unit = Number(lines[i + 3])
    if (k === 2 && v === 'ENTITIES') {
      entities = true
      continue
    }
    if (!entities) continue
    if (k === 0) {
      if (v === 'ENDSEC') {
        entities = false
        break
      }
      entity = { type: v, pairs: [] }
      records.push(entity)
    } else if (entity) entity.pairs.push([k, v])
  }
  const factor = scale ?? { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1 }[unit]
  check(Number.isFinite(factor) && factor > 0, 'Supply DXF metres per unit')
  const groups = new Map(),
    features = []
  const holes = []
  const add = (name, p, profile) => {
    const polygon = profile ? profileGeometry(profile).polygon : ring(p)
    if (name.startsWith('PW_HOLE__')) {
      holes.push({ parent: name.slice(9), polygon, profile })
      return
    }
    check(features.length < 2000, 'Too many rooms')
    const cut = name.indexOf('__'),
      id = cut < 0 ? '' : name.slice(cut + 2)
    const [kind, variant = 'cantilevered', rail = 'glass'] = (
      cut < 0 ? name : name.slice(0, cut)
    ).split('.')
    const balcony = kind === 'balcony' ? { variant, rail } : {}
    features.push({
      geometry: { type: 'Polygon', coordinates: [[...polygon, polygon[0]]] },
      properties: {
        ...balcony,
        ...(profile ? { profile } : {}),
        kind: Object.hasOwn(rooms, kind) ? kind : 'empty',
        id: valid(id) ? id : 'dxf' + features.length,
      },
    })
  }
  for (const { type, pairs } of records) {
    const values = (k) => pairs.filter((a) => a[0] === k).map((a) => a[1])
    const name = values(8)[0] ?? '0'
    if (
      layer !== undefined &&
      layer !== name &&
      !(name.startsWith('PW_HOLE__') && layer.endsWith('__' + name.slice(9)))
    )
      continue
    if (['TEXT', 'MTEXT', 'DIMENSION'].includes(type)) continue
    check(
      (['LINE', 'LWPOLYLINE'].includes(type) || (curves && ['ARC', 'CIRCLE'].includes(type))) &&
        (curves || values(42).every((v) => +v === 0)) &&
        [30, 31, 38, 210, 220].every((k) => values(k).every((v) => +v === 0)) &&
        values(230).every((v) => +v === 1),
      'Expected straight planar LINE or closed LWPOLYLINE',
    )
    const pt = (i, k = 10) =>
      [+values(k)[i] * factor, -values(k + 10)[i] * factor].map((n) => (n === 0 ? 0 : n))
    if (type === 'CIRCLE' || type === 'ARC') {
      const start = type === 'CIRCLE' ? 0 : +values(50)[0]
      const sweep = type === 'CIRCLE' ? 360 : (((+values(51)[0] - start) % 360) + 360) % 360
      if (nativeCurves) {
        const c = pt(0),
          r = +values(40)[0] * factor
        check(r > 0 && Number.isFinite(sweep) && sweep > 0, 'Invalid arc')
        if (type === 'CIRCLE') add(name, null, circleProfile(c, r))
        else {
          const point = (angle) => [
            c[0] + r * Math.cos((angle * Math.PI) / 180),
            c[1] - r * Math.sin((angle * Math.PI) / 180),
          ]
          if (!groups.has(name)) groups.set(name, [])
          groups
            .get(name)
            .push([point(start), point(start + sweep), -Math.tan((sweep * Math.PI) / 720)])
        }
        continue
      }
      const points = arcPoints(pt(0), +values(40)[0] * factor, -start, -sweep, curveError)
      if (type === 'CIRCLE') add(name, points)
      else {
        if (!groups.has(name)) groups.set(name, [])
        const list = groups.get(name)
        check(list.length + points.length <= 5001, 'Excessive linework')
        for (let i = 1; i < points.length; i++) list.push([points[i - 1], points[i]])
      }
    } else if (type === 'LINE') {
      if (!groups.has(name)) groups.set(name, [])
      const a = pt(0),
        b = pt(0, 11)
      check(
        dist(a, b) > tolerance && groups.get(name).length < 5000,
        'Invalid or excessive linework',
      )
      groups.get(name).push([a, b])
    } else {
      const n = +values(90)[0]
      check(
        +values(70)[0] & 1 && n <= 512 && n === values(10).length && n === values(20).length,
        'Open or incomplete contour',
      )
      const bulges = []
      for (const [code, value] of pairs) {
        if (code === 10) bulges.push(0)
        if (code === 42) {
          check(bulges.length && Number.isFinite(+value), 'Malformed bulge')
          bulges[bulges.length - 1] = +value
        }
      }
      if (nativeCurves && bulges.some(Boolean)) {
        add(name, null, {
          points: Array.from({ length: n }, (_, i) => pt(i)),
          bulges: bulges.map((v) => -v),
        })
        continue
      }
      const path = []
      for (let i = 0; i < n; i++) {
        const a = pt(i),
          b = pt((i + 1) % n),
          s = -bulges[i]
        if (!s) {
          path.push(a)
          continue
        }
        const k = (1 - s * s) / (4 * s),
          dx = b[0] - a[0],
          dy = b[1] - a[1]
        const center = [(a[0] + b[0]) / 2 - dy * k, (a[1] + b[1]) / 2 + dx * k]
        const start = (Math.atan2(a[1] - center[1], a[0] - center[0]) * 180) / Math.PI
        path.push(
          ...arcPoints(
            center,
            dist(a, center),
            start,
            (4 * Math.atan(s) * 180) / Math.PI,
            curveError,
          ).slice(0, -1),
        )
        check(path.length <= 512, 'Excessive curved contour')
      }
      add(name, path)
    }
  }
  for (const [name, segments] of groups)
    while (segments.length) {
      const [a, b, first = 0] = segments.pop(),
        loop = [a, b],
        bulges = [first]
      while (dist(loop[0], loop.at(-1)) > tolerance) {
        const links = []
        segments.forEach(([a, b, s = 0], i) => {
          if (dist(a, loop.at(-1)) <= tolerance) links.push([i, b, s])
          if (dist(b, loop.at(-1)) <= tolerance) links.push([i, a, -s])
        })
        check(links.length === 1 && loop.length <= 512, 'Ambiguous or open wall chain')
        const [[i, end, s]] = links
        bulges.push(s)
        segments.splice(i, 1)
        loop.push(end)
      }
      loop.pop()
      add(name, loop, bulges.some(Boolean) ? { points: loop, bulges } : undefined)
    }
  for (const { parent, polygon, profile } of holes) {
    const host = features.find((f) => f.properties.id === parent)
    check(host, 'Unmatched hole layer')
    host.geometry.coordinates.push(polygon)
    ;(host.properties.holeProfiles ??= []).push(profile ?? polygon)
  }
  check(features.length > 0, 'No closed rooms found')
  return importPlan({ type: 'FeatureCollection', features })
}
export function writeDXF(doc, level = doc.levels[0].id) {
  const floor = unitScene(doc)
    .document()
    .levels.find((l) => l.id === level)
  check(floor, 'Unknown level')
  const a = [
    0,
    'SECTION',
    2,
    'HEADER',
    9,
    '$INSUNITS',
    70,
    6,
    0,
    'ENDSEC',
    0,
    'SECTION',
    2,
    'ENTITIES',
  ]
  for (const s of floor.spaces) {
    const write = (name, profile) => {
      const p = Array.isArray(profile) ? profile : profile.points
      const points = dist(p[0], p.at(-1)) < 1e-7 ? p.slice(0, -1) : p
      a.push(
        0,
        'LWPOLYLINE',
        100,
        'AcDbEntity',
        8,
        name,
        100,
        'AcDbPolyline',
        90,
        points.length,
        70,
        1,
      )
      for (const [i, [x, y]] of points.entries()) {
        a.push(10, x, 20, -y)
        if (profile.bulges?.[i]) a.push(42, -profile.bulges[i])
      }
    }
    write(
      (s.kind === 'balcony' ? [s.kind, s.variant, s.rail].join('.') : s.kind) + '__' + s.id,
      s.profile ?? s.polygon,
    )
    for (const h of s.holes ?? []) write('PW_HOLE__' + s.id, h)
  }
  return [...a, 0, 'ENDSEC', 0, 'EOF', ''].join('\n')
}
export function transformPlan(doc, { mirror = false, rotation = 0, x = 0, y = 0 } = {}) {
  const next = unitScene(doc).document()
  const tx = ([u, v]) => {
    const [a, b] = spin([mirror ? -u : u, v], rotation)
    return [a + x, b + y]
  }
  check(
    !next.attachments.length || (!rotation && !mirror),
    'Remap directional attachments before reorientation',
  )
  for (const l of next.levels) {
    for (const r of l.spaces) {
      if (r.profile) r.profile = transformLoop(r.profile, tx, mirror)
      if (r.holes) r.holes = r.holes.map((h) => transformLoop(h, tx, mirror))
      r.polygon = ring(r.polygon.map(tx))
      for (const i of r.items ?? []) {
        const q = tx([i.x, i.y])
        i.x = q[0]
        i.y = q[1]
        i.rotation = (mirror ? 180 - i.rotation : i.rotation) + rotation
      }
    }
    for (const op of l.openings) {
      op.start = tx(op.start)
      op.end = tx(op.end)
      if (mirror && op.hinge) op.hinge = op.hinge === 'left' ? 'right' : 'left'
    }
  }
  return unitScene(next).document()
}
