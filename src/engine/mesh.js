import { physicalView } from '../renderers/spatialView.js'
import { createSpatialIndex } from './spatial.js'
import { compile } from './geometry.js'
// Backend-independent, retained opaque/translucent triangle stream for a unit.
// This is an architectural massing/interior preview, not a vector tessellator.
import { unitScene } from './unit.js'
import { unitData } from '../renderers/unitParts.js'
import { wallGeometry } from '../renderers/walls.js'
import { prismSurfaces, roomColor, tintSide } from '../renderers/surfaces.js'
import { triangles, spin } from './polygon.js'
import { check } from './geometry.js'
const stride = 7,
  MAX_VERTICES = 600_000
const rgba = (c, a) => [
  ...c
    .slice(1)
    .match(/../g)
    .map((x) => parseInt(x, 16) / 255),
  a,
]
const settings = (o, doc) => {
  const v = {
    floor: doc.levels[0].id,
    view: 'isometric',
    walls: 'low',
    furnished: true,
    rotation: 0,
    ...o,
  }
  check(
    ['isometric', 'cutaway'].includes(v.view) &&
      ['auto', 'low', 'full', 'off'].includes(v.walls) &&
      typeof v.furnished === 'boolean' &&
      Number.isFinite(v.rotation),
    'Invalid mesh options',
  )
  const l = doc.levels.find((l) => l.id === (v.floor ?? doc.levels[0].id))
  check(l, 'Unknown mesh floor')
  return [v, l]
}
function makeChunk(record, kind, origin, emit) {
  const opaque = [],
    transparent = [],
    centers = [],
    bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  let count = 0,
    surfaceCount = 0
  function face(p, kind, c, alpha) {
    // Triangulate concave horizontal slabs. Vertical prism faces are convex.
    const ts =
      kind === 'side'
        ? [
            [p[0], p[1], p[2]],
            [p[0], p[2], p[3]],
          ]
        : triangles(p.map((q) => q.slice(0, 2))).map((t) => t.map((q) => [...q, p[0][2]]))
    if (kind === 'bottom') for (const t of ts) t.reverse()
    let fill = c
    if (kind === 'side') {
      const [a, b] = p,
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        len = Math.hypot(dx, dy)
      fill = tintSide(c, 0.81 + (0.13 * (dy - dx)) / (Math.SQRT2 * len))
    }
    const color = rgba(fill, alpha),
      dst = alpha < 1 ? transparent : opaque
    for (const t of ts) {
      check((count += 3) <= MAX_VERTICES, 'Mesh vertex budget exceeded')
      const q = t.map((p) => p.map((n, i) => n - origin[i]))
      if (alpha < 1) centers.push(...[0, 1, 2].map((i) => q.reduce((n, p) => n + p[i], 0) / 3))
      for (const p of q) {
        for (let i = 0; i < 3; i++) {
          bounds[i] = Math.min(bounds[i], p[i])
          bounds[i + 3] = Math.max(bounds[i + 3], p[i])
        }
        dst.push(...p, ...color)
      }
    }
    surfaceCount++
  }
  function prism(p, z, h, c, a = 1) {
    prismSurfaces(p, z, h, (p, k) => face(p, k, c, a), { bottom: true })
  }
  emit(prism)
  return Object.freeze({
    id: kind + '/' + record.id,
    element: record.element ?? record.id,
    kind,
    opaque: new Float32Array(opaque),
    transparent: new Float32Array(transparent),
    centers: new Float64Array(centers),
    vertexCount: count,
    surfaceCount,
    bounds: Object.freeze(bounds),
    pickBounds: Object.freeze(bounds.map(Math.fround)),
  })
}
function concatenate(chunks, key, Type) {
  const out = new Type(chunks.reduce((n, p) => n + p[key].length, 0))
  let index = 0
  for (const part of chunks) {
    out.set(part[key], index)
    index += part[key].length
  }
  return out
}
function assembleUnit(chunks, origin, prior, variant) {
  const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  let vertexCount = 0,
    surfaceCount = 0,
    opaqueCount = 0,
    packed
  for (const part of chunks) {
    vertexCount += part.vertexCount
    surfaceCount += part.surfaceCount
    opaqueCount += part.opaque.length / stride
    for (let i = 0; i < 3; i++) {
      bounds[i] = Math.min(bounds[i], part.bounds[i])
      bounds[i + 3] = Math.max(bounds[i + 3], part.bounds[i + 3])
    }
  }
  check(
    vertexCount > 0 && vertexCount <= MAX_VERTICES && bounds.every(Number.isFinite),
    'Mesh vertex budget exceeded',
  )
  const glass = chunks.filter((p) => p.transparent.length)
  const old = prior?.chunks.filter((p) => p.transparent.length)
  const same = old?.length === glass.length && glass.every((p, i) => p === old[i])
  return Object.freeze({
    chunks: Object.freeze(chunks),
    origin,
    variant,
    stride,
    vertexCount,
    opaqueCount,
    surfaceCount,
    bounds: Object.freeze(bounds),
    get opaque() {
      return (packed ??= concatenate(chunks, 'opaque', Float32Array))
    },
    transparent: same ? prior.transparent : concatenate(glass, 'transparent', Float32Array),
    centers: same ? prior.centers : concatenate(glass, 'centers', Float64Array),
  })
}
function compose(scene, options, prior) {
  const { parts, state } = unitData(scene)
  const [o, l] = settings(options, state.doc)
  const level = parts.get(l.id),
    origin = level.origin
  const raw = ([a, b, z = 0]) => {
    const [x, y] = spin([a, b], o.rotation % 360)
    return [(x - y) * 0.8660254, (x + y) * 0.5 - z]
  }
  const side = (s) => raw(s.b)[0] - raw(s.a)[0] > 1e-8
  const facing = o.walls === 'auto' ? level.segments.map((s) => (side(s) ? '1' : '0')).join('') : ''
  const key = JSON.stringify([o.walls, o.view, o.furnished, facing])
  if (prior?.level === level && key === prior.key) return prior
  const centered = prior && prior.mesh.origin.every((v, i) => origin[i] === v)
  const registry = new Map(),
    chunks = []
  let total = 0
  function use(record, kind, mode, emit) {
    let entry = centered ? prior.registry.get(record) : null
    if (!entry || entry.mode !== mode)
      entry = { mode, chunk: makeChunk(record, kind, origin, emit) }
    registry.set(record, entry)
    total += entry.chunk.vertexCount
    check(total <= MAX_VERTICES, 'Mesh vertex budget exceeded')
    if (entry.chunk.vertexCount) chunks.push(entry.chunk)
  }
  for (const r of l.spaces) {
    const slab = level.slabs.get(r.id)
    use(slab, 'slab', '', (prism) => {
      for (const p of slab.cells ?? [slab.polygon]) prism(p, -0.18, 0.18, roomColor(slab.kind))
    })
    if (o.furnished)
      for (const item of r.items ?? []) {
        const fixture = level.fixtures.get(item.id)
        use(fixture, 'fixture', '', (prism) => {
          for (const args of fixture.prisms) prism(...args)
        })
      }
  }
  if (o.walls !== 'off')
    for (const wall of level.walls) {
      const mode = o.walls === 'auto' ? o.view + side(wall.seg) : o.walls
      use(wall, 'wall', mode, (prism) => wallGeometry(wall.seg, l, raw, o, prism))
    }
  const unchanged =
    prior?.mesh.chunks.length === chunks.length &&
    chunks.every((p, i) => prior.mesh.chunks[i] === p)
  return {
    key,
    level,
    registry,
    mesh: unchanged
      ? prior.mesh
      : assembleUnit(
          chunks,
          origin,
          prior?.mesh,
          JSON.stringify([l.id, o.walls, o.view, o.furnished]),
        ),
  }
}
// Each model keeps at most four recently used levels and 600k live vertices.
// Evicted snapshots stay valid for callers. Applying an edit never mutates them.
export function unitStore(input) {
  let scene = unitScene(input),
    builds = 0,
    reuses = 0,
    revision = 0,
    active,
    options
  const entries = new Map()
  function keep(floor, entry) {
    entries.delete(floor)
    entries.set(floor, entry)
    let n = 0
    for (const v of entries.values()) n += v.mesh.vertexCount
    while (entries.size > 4 || n > MAX_VERTICES) {
      const first = entries.keys().next().value
      n -= entries.get(first).mesh.vertexCount
      entries.delete(first)
    }
  }
  function mesh(o = {}) {
    const floor = o.floor ?? unitData(scene).state.doc.levels[0].id
    const prior = entries.get(floor),
      next = compose(scene, o, prior)
    if (next.mesh === prior?.mesh) reuses++
    else builds++
    active = floor
    options = { ...o, floor }
    keep(floor, next)
    return next.mesh
  }
  function stage(command) {
    const base = scene,
      next = base.edit(command)
    const target = unitData(base).state.registry.get(command.id)
    const floor = target.level.id,
      prior = entries.get(active)
    const entry = prior && floor === active ? compose(next, options, prior) : prior
    const before = prior?.mesh.chunks ?? [],
      after = entry?.mesh.chunks ?? []
    const oldSet = new Set(before),
      newSet = new Set(after)
    const changed = after.filter((p) => !oldSet.has(p))
    const receipt = Object.freeze({
      revision: revision + 1,
      floor,
      target: command.id,
      retained: next.retention(),
      validation: next.workStats().validation,
      activeFloor: active,
      visibleChanged: entry?.mesh !== prior?.mesh,
      retainedChunks: after.length - changed.length,
      rebuiltChunks: changed.length,
      removedChunks: before.filter((p) => !newSet.has(p)).length,
      changedBytes: changed.reduce((n, p) => n + p.opaque.byteLength + p.transparent.byteLength, 0),
    })
    return {
      next,
      receipt,
      apply() {
        check(scene === base, 'Stale unit edit')
        if (entry && floor === active) {
          keep(active, entry)
          if (receipt.visibleChanged) builds++
        }
        revision++
        scene = next
        return receipt
      },
    }
  }
  const model = Object.freeze({
    mesh,
    edit: (command) => stage(command).apply(),
    document: () => scene.document(),
    stats: () => ({ builds, reuses }),
  })
  return {
    model,
    stage,
    scene: () => scene,
    deactivate() {
      active = options = undefined
    },
  }
}
export function createUnitMeshModel(input) {
  return unitStore(input).model
}
// Orthographic camera shared by GPU and CPU reference tests. Device pixel aspect
// ratio is preserved. Larger depth values are closer to the observer.
export function meshCamera(mesh, angle, width, height) {
  check(
    [angle, width, height].every(Number.isFinite) && width > 0 && height > 0,
    'Invalid mesh camera',
  )
  const a = ((angle % 360) * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a)
  const project = ([x, y, z]) => {
    const u = c * x - s * y,
      v = s * x + c * y
    return [((u - v) * Math.sqrt(3)) / 2, (u + v) / 2 - z, u + v + z]
  }
  const [x, y, z, X, Y, Z] = mesh.bounds,
    points = []
  for (const a of [x, X])
    for (const b of [y, Y]) for (const c of [z, Z]) points.push(project([a, b, c]))
  const ranges = [0, 1, 2].map((i) => [
    Math.min(...points.map((p) => p[i])),
    Math.max(...points.map((p) => p[i])),
  ])
  const mid = ranges.map(([a, b]) => (a + b) / 2),
    span = ranges.map(([a, b]) => Math.max(b - a, 0.001))
  const scale = 0.9 * Math.min(width / span[0], height / span[1]),
    factors = [(2 * scale) / width, (2 * scale) / height, 1.8 / span[2]]
  const clip = (p) => project(p).map((v, i) => (v - mid[i]) * factors[i] * (i === 0 ? 1 : -1))
  return { cs: [c, s], mid, factors, project, clip }
}
// Sort only transparent triangles. Opaque triangles use the hardware depth buffer.
export function sortTranslucent(mesh, camera, target = new Float32Array(mesh.transparent.length)) {
  const { centers, transparent } = mesh,
    indices = Array.from({ length: centers.length / 3 }, (_, i) => i),
    depth = indices.map((i) => camera.project(centers.subarray(i * 3, i * 3 + 3))[2])
  indices.sort((a, b) => depth[a] - depth[b] || a - b)
  for (let j = 0; j < indices.length; j++) {
    const i = indices[j] * stride * 3
    target.set(transparent.subarray(i, i + stride * 3), j * stride * 3)
  }
  return target
}

// Retain one complete physical view. Collect the same placed prisms that
// feed the physical SVG renderer, before projection or hidden-face removal.
export function createInteriorMeshModel(input) {
  let current,
    previous,
    stats = { rebuilt: 0, retained: 0, bytes: 0 }
  function replace(d) {
    createSpatialIndex(d)
    current = compile(d)
  }
  replace(input)
  function mesh(options = {}) {
    const v = current.get(options.wing ?? current.volumes[0].id)
    const o = { view: 'apartment', walls: 'low', ...options }
    check(
      v.kind === 'wing' &&
        ['apartment', 'cutaway', 'exploded'].includes(o.view) &&
        ['auto', 'low', 'full', 'off'].includes(o.walls),
      'Invalid interior mesh view',
    )
    const groups = new Map()
    physicalView(current, o, v, (id, ...args) => {
      if (!groups.has(id)) groups.set(id, [])
      groups.get(id).push(args)
    })
    const variant = v.id + '/' + o.view,
      origin = [0, 0, 0],
      cache = new Map(),
      chunks = []
    let total = 0,
      bytes = 0,
      retained = 0
    for (const [id, parts] of groups) {
      const key = JSON.stringify(parts),
        old = previous?.cache.get(id)
      const part =
        old?.key === key
          ? old.part
          : makeChunk({ id }, 'interior', origin, (emit) => {
              for (const args of parts) emit(...args)
            })
      check((total += part.vertexCount) <= MAX_VERTICES, 'Mesh vertex budget exceeded')
      if (old?.part === part) retained++
      bytes += part.opaque.byteLength + part.transparent.byteLength + part.centers.byteLength
      cache.set(id, { key, part })
      chunks.push(part)
    }
    const last = previous?.mesh
    const next =
      last?.variant === variant &&
      last.chunks.length === chunks.length &&
      chunks.every((p, i) => last.chunks[i] === p)
        ? last
        : assembleUnit(chunks, origin, last, variant)
    previous = { mesh: next, cache }
    stats = { rebuilt: chunks.length - retained, retained, bytes }
    return next
  }
  return Object.freeze({
    mesh,
    replace,
    stats: () => ({ ...stats }),
    clear: () => {
      previous = undefined
      stats = { retained: 0, rebuilt: 0, bytes: 0 }
    },
  })
}
