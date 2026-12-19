import { landscape } from './tourGarden.js'
import { lightField } from './tourLight.js'
import { roundedBox } from './profiles.js'
import { siteShell, unitShell } from './tourShell.js'
import { fittings } from './tourFittings.js'
import { transform, levelOf } from './tourPlan.js'
import { center, sub, cross, unit, add, dot } from './tourCamera.js'

const palette = {
  oak: 'cc9966',
  wood: '875133',
  plaster: 'f9ebd2',
  stone: 'bcae96',
  concrete: 'ab9c89',
  leaf: '567438',
  water: '3f8f95',
  glass: '86bbca',
  lawn: '92a36a',
  metal: '4d5455',
  paint: '456361',
  roof: '48575c',
  leather: 'c06137',
  fabric: '53898a',
  linen: 'f1e2cf',
  ceramic: 'fffaf1',
  screen: '152435',
  brass: 'b58849',
}
const groups = ['solid', 'walls', 'ceiling', 'roof', 'fixture', 'context', 'cap']
export const stride = 11
function material(role) {
  const hex = palette[role] ?? (role.startsWith('#') ? role.slice(1) : 'ccc0a6')
  return [
    ...[0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
    Object.keys(palette).indexOf(role),
  ]
}
// Positions are re-based exactly once, after double precision placement.
export function makeBatch(plan, scope, detail = 'high', emitFixture = fittings) {
  const levels = scope.exterior
    ? Object.values(plan.document.interiors ?? {}).flatMap((u) => u.levels)
    : [levelOf(plan, scope)]
  const items = levels.flatMap((l) => l.spaces.flatMap((s) => s.items))
  const features = plan.document.features ?? []
  const trees = features.filter((f) => f.kind === 'tree').length
  const parts = items.reduce((sum, i) => sum + (i.parts?.length ?? 0), 0)
  if (
    parts * 24 +
      items.length * (detail === 'high' ? 420 : 150) +
      trees * (detail === 'high' ? 2200 : 750) >
    960000
  )
    throw RangeError('Estimated tour geometry exceeds the ' + detail + ' detail budget')
  const origin = center(scope.bounds),
    vertices = [],
    opaque = [],
    glass = [],
    ranges = [],
    boxes = new Map()
  let fixture = false,
    context = false
  const diagnostics = []
  const writer = {
    box(owner, role, c, size, rotation = 0, radius = 0, group) {
      const height = scope.bounds[2] + 1.12 - scope.origin[2]
      if (
        !scope.exterior &&
        group === 'walls' &&
        c[2] - size[2] / 2 < height &&
        c[2] + size[2] / 2 > height
      )
        writer.box(
          owner,
          '#edd3a9',
          [c[0], c[1], height],
          [size[0], size[1], 0.008],
          rotation,
          0,
          'cap',
        )
      const key = size.join(',') + ':' + radius
      if (!boxes.has(key)) boxes.set(key, roundedBox(size, radius, detail === 'high' ? 3 : 1))
      writer.shape(owner, role, boxes.get(key), c, rotation, group)
    },
    face(owner, role, points, group) {
      const a = points[0],
        idx = [],
        normals = []
      let n
      for (let i = 2; i < points.length; i++) {
        const v = cross(sub(points[i - 1], a), sub(points[i], a))
        if (Math.hypot(...v) < 1e-10) continue
        n ??= unit(v)
        idx.push(0, i - 1, i)
      }
      if (!n) return
      for (const p of points) normals.push(...n)
      writer.shape(
        owner,
        role,
        { positions: points.flat(), indices: idx, normals },
        [0, 0, 0],
        0,
        group,
      )
    },
    shape(owner, role, mesh, c, rotation = 0, group = fixture ? 'fixture' : 'solid') {
      if (context && !scope.exterior) group = 'context'
      if (scope.exterior && group === 'walls') group = 'solid'
      const isGlass = role === 'glass',
        indices = isGlass ? glass : opaque,
        start = indices.length,
        base = vertices.length / stride
      const { positions: p, normals: n } = mesh
      if (base + p.length / 3 > 1200000) throw RangeError('Tour vertex budget exhausted')
      const angle = ((rotation + (context ? 0 : scope.angle)) * Math.PI) / 180,
        cs = Math.cos(angle),
        sn = Math.sin(angle)
      const t = sub(context ? c : transform(scope, c), origin),
        color = material(role)
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
      for (let i = 0; i < p.length; i += 3) {
        const x = t[0] + cs * p[i] - sn * p[i + 1],
          y = t[1] + sn * p[i] + cs * p[i + 1],
          z = t[2] + p[i + 2]
        vertices.push(
          x,
          y,
          z,
          cs * n[i] - sn * n[i + 1],
          sn * n[i] + cs * n[i + 1],
          n[i + 2],
          ...color,
          groups.indexOf(group),
        )
        b[0] = Math.min(b[0], x)
        b[1] = Math.min(b[1], y)
        b[2] = Math.min(b[2], z)
        b[3] = Math.max(b[3], x)
        b[4] = Math.max(b[4], y)
        b[5] = Math.max(b[5], z)
      }
      for (const i of mesh.indices) indices.push(i + base)
      ranges.push({
        owner,
        role,
        group,
        center: center(b),
        bounds: b,
        start,
        count: indices.length - start,
      })
    },
  }
  if (plan.document.version === 2) {
    context = true
    landscape(plan.document, writer, plan.scopes[0].bounds, detail, plan.presentation)
    context = false
  }
  if (scope.exterior)
    siteShell(plan.document, writer, { presentation: plan.presentation, diagnostics })
  else {
    const l = levelOf(plan, scope)
    unitShell(l, scope.prefix, writer)
    fixture = true
    for (const room of l.spaces)
      for (const item of room.items) emitFixture(item, l.z, scope.prefix + item.id, writer, detail)
  }
  for (const r of ranges) if (r.role === 'glass') r.start += opaque.length
  return {
    origin,
    diagnostics,
    detail,
    angle: scope.angle,
    exterior: scope.exterior,
    story: scope.bounds[5] - scope.bounds[2],
    field: lightField(
      scope.exterior ? null : levelOf(plan, scope),
      scope,
      origin,
      detail === 'high' ? 512 : 256,
    ),
    vertices: new Float32Array(vertices),
    indices: new Uint32Array(opaque.concat(glass)),
    ranges,
    opaque: opaque.length,
    glass: ranges.filter((r) => r.role === 'glass'),
    cut: scope.bounds[2] + 1.12 - origin[2],
  }
}

// Broad-phase slabs followed by two-sided triangle intersection on the same buffers as WebGL.
export function intersect(batch, eye, dir, indoor, limit = Infinity) {
  const { vertices: v, indices, origin, cut } = batch
  const o = sub(eye, origin)
  let hit
  const point = (k) => {
    const i = indices[k] * stride
    return [v[i], v[i + 1], v[i + 2]]
  }
  for (const r of batch.ranges) {
    if (
      r.role === 'glass' ||
      (!indoor && ['ceiling', 'context'].includes(r.group)) ||
      (indoor && r.group === 'cap')
    )
      continue
    let lo = 0.001,
      hi = limit
    for (let i = 0; i < 3; i++) {
      const a = (r.bounds[i] - o[i]) / (dir[i] || 1e-18),
        b = (r.bounds[i + 3] - o[i]) / (dir[i] || 1e-18)
      lo = Math.max(lo, Math.min(a, b))
      hi = Math.min(hi, Math.max(a, b))
    }
    if (hi + 1e-5 < lo) continue
    for (let j = r.start; j < r.start + r.count; j += 3) {
      const a = point(j),
        e = sub(point(j + 1), a),
        f = sub(point(j + 2), a),
        p = cross(dir, f),
        det = dot(e, p)
      if (Math.abs(det) < 1e-10) continue
      const s = sub(o, a),
        u = dot(s, p) / det
      if (u < 0 || u > 1) continue
      const q = cross(s, e),
        b = dot(dir, q) / det
      if (b < 0 || u + b > 1) continue
      const d = dot(f, q) / det
      if (d > 0.001 && d < limit && (indoor || r.group !== 'walls' || o[2] + dir[2] * d <= cut)) {
        limit = d
        hit = { element: r.owner, distance: d, point: add(eye, dir, d) }
      }
    }
  }
  return hit
}
