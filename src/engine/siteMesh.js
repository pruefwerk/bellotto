import { facadePanels } from '../renderers/facade.js'
import { mounts, panels } from '../renderers/equipment.js'
// A retained site massing mesh, derived from the existing structural shells.
// The detailed SVG renderer remains authoritative. Mesh anchors use the same
// version-2 document and world coordinates, not SVG pixels.
import { check, world, shape, bounds } from './geometry.js'
import { unitScene } from './unit.js'
import { anchor, apartmentOpener } from '../annotations/anchors.js'
import { partitionSite, reviseSite, wingDependencies, subtreeEdits } from './siteStructure.js'
import { combineShells, shell } from './solid.js'
import { prismSurfaces, tintSide } from '../renderers/surfaces.js'
import { rect2, turn } from './polygon.js'
import { overlays } from '../annotations/overlays.js'
import { layers, withLayers } from './projection.js'
import { escape } from './model.js'

const MAX_VERTICES = 600_000,
  STRIDE = 7
const paint = {
  lawn: '#cfe2d1',
  water: '#99c7df',
  road: '#acbac7',
  parking: '#c2ccd5',
  path: '#e5daca',
}
const rgba = (c) => [
  ...c
    .slice(1)
    .match(/../g)
    .map((x) => parseInt(x, 16) / 255),
  1,
]
const delta = (a, b) => a.map((n, i) => n - b[i])
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a]
const quad = (e) => rect2(0, 0, e.w, e.d)
const hull = (points) => {
  const p = [...new Map(points.map((q) => [q.join(','), q])).values()].sort(
    (a, b) => a[0] - b[0] || a[1] - b[1],
  )
  if (p.length < 3) return p
  const chain = (ps) => {
    const out = []
    for (const q of ps) {
      while (out.length >= 2 && turn(out.at(-2), out.at(-1), q) <= 1e-8) out.pop()
      out.push(q)
    }
    return out.slice(0, -1)
  }
  return [...chain(p), ...chain([...p].reverse())]
}
// Clip coordinates use the actual framebuffer aspect, but CSS viewport units
// for interactive overlays. This also handles a reduced GPU pixel budget.
export function meshScreenPoint(mesh, camera, position, width, height) {
  const [x, y, z] = camera.clip(delta(position, mesh.origin))
  return [((x + 1) * width) / 2, ((1 - y) * height) / 2, z]
}

// A copy with an explicitly overridden opaque stream keeps its own semantics.
const streams = new WeakMap()
export function meshStreams(mesh) {
  return streams.get(mesh) ?? (mesh.opaqueCount !== undefined ? mesh.chunks : [mesh])
}

// A projected box is conservative even for concave and overlapping solids.
// Use the rounded bounds of actual float vertices for the picking broad phase.
function covers(chunk, camera, width, height, x, y) {
  const [a, b, c, A, B, C] = chunk.pickBounds
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    d = -Infinity
  for (const X of [a, A])
    for (const Y of [b, B])
      for (const Z of [c, C]) {
        const [u, v] = camera.clip([X, Y, Z]),
          px = ((u + 1) * width) / 2,
          py = ((1 - v) * height) / 2
        l = Math.min(l, px)
        r = Math.max(r, px)
        t = Math.min(t, py)
        d = Math.max(d, py)
      }
  return x >= l - 0.001 && x <= r + 0.001 && y >= t - 0.001 && y <= d + 0.001
}
// Visible opaque surface pick. Matches CW clip-space culling and LEQUAL depth.
// Deliberately evaluated on demand, not on every camera frame.
export function pickSiteMesh(mesh, camera, width, height, x, y) {
  if (
    ![width, height, x, y].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0 ||
    x < 0 ||
    x > width ||
    y < 0 ||
    y > height
  )
    return null
  let near = 1,
    owner = null,
    selected,
    triangle
  for (const chunk of meshStreams(mesh)) {
    if (chunk.pickBounds && !covers(chunk, camera, width, height, x, y)) continue
    const buffer = chunk.opaque
    const point = (i) => {
      const [a, b, z] = camera.clip(buffer.subarray(i, i + 3))
      return [((a + 1) * width) / 2, ((1 - b) * height) / 2, z]
    }
    for (let i = 0, t = 0; i < buffer.length; i += 21, t++) {
      const a = point(i),
        b = point(i + 7),
        c = point(i + 14),
        det = turn(a, b, c)
      if (det <= 1e-8) continue
      const u = turn(a, [x, y], c) / det,
        v = turn(a, b, [x, y]) / det
      if (u < -1e-8 || v < -1e-8 || u + v > 1 + 1e-8) continue
      const z = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])
      if (z >= -1 && z <= near) {
        near = z
        selected = chunk
        triangle = t
        owner = chunk.element ?? chunk.id ?? mesh.owners[mesh.triangleOwners[t]]
      }
    }
  }
  const mount = selected?.mounts?.find((m) => triangle >= m.start && triangle < m.end)
  if (mount) owner = mount.id
  return owner === null ? null : { element: owner, depth: near }
}

const heights = { lawn: -0.06, water: -0.04, road: -0.03, parking: -0.02, path: -0.01 }
function chunkFor(e, origin, shell) {
  const data = [],
    box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  let surfaces = 0
  const equipment = []
  function face(p, fill) {
    const color = rgba(fill)
    // Solid shell pieces are convex, planar, outward-oriented faces. Skip
    // degenerate triangles introduced by clipping coplanar boundary segments.
    for (let j = 1; j + 1 < p.length; j++) {
      const t = [p[0], p[j], p[j + 1]].map((q) => delta(q, origin))
      if (Math.hypot(...cross(delta(t[1], t[0]), delta(t[2], t[0]))) <= 1e-9) continue
      check(data.length / STRIDE + 3 <= MAX_VERTICES, 'Site mesh vertex budget exceeded')
      for (const q of t) {
        check(q.every(Number.isFinite), 'Non-finite mesh coordinate')
        for (let i = 0; i < 3; i++) {
          box[i] = Math.min(box[i], q[i])
          box[i + 3] = Math.max(box[i + 3], q[i])
        }
        data.push(...q, ...color)
      }
    }
    surfaces++
  }
  function surface(e, z, color) {
    face(
      quad(e).map((q) => world(e, [...q, z])),
      color,
    )
  }
  function tree(e) {
    const [x, y] = world(e, [e.w / 2, e.d / 2, 0]),
      r = Math.max(0.2, Math.min(e.w, e.d) / 2)
    const oct = (radius, z) =>
      Array.from({ length: 8 }, (_, i) => [
        x + Math.cos((i * Math.PI) / 4) * radius,
        y + Math.sin((i * Math.PI) / 4) * radius,
        z,
      ])
    prismSurfaces(
      oct(r * 0.12, 0).map((q) => q.slice(0, 2)),
      0,
      r * 1.6,
      (p) => face(p, '#8e7962'),
    )
    const low = oct(r * 0.83, r * 1.25),
      mid = oct(r, r * 2.35),
      high = [x, y, r * 3.65],
      bottom = [x, y, r * 0.85]
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8,
        color = tintSide('#92b59a', 0.82 + 0.16 * Math.cos((i * Math.PI) / 4))
      face([low[i], low[j], mid[j], mid[i]], color)
      face([mid[i], mid[j], high], color)
      face([low[j], low[i], bottom], color)
    }
  }

  if (e.kind === 'site') surface(e, -0.08, '#eaf0e8')
  else if (e.kind === 'tree') tree(e)
  else if (e.kind !== 'building') surface(e, heights[e.kind], paint[e.kind])
  else {
    const b = e.owner
    const facades = new Map(
      b.wings.filter((w) => w.facade || w.facadeOpenings).map((w) => [w.id, w]),
    )
    const installed = new Map(
      b.wings.filter((w) => w.mounts?.length).map((w) => [w.id, { w, items: mounts(w) }]),
    )
    for (const f of shell(b)) {
      const [nx, ny, nz] = f.normal
      const base =
        f.tag === 'roof'
          ? b.wings.every((w) => w.roof === 'green')
            ? '#86ac8e'
            : '#758da7'
          : f.tag === 'base'
            ? '#adbdcb'
            : '#e6ecf3'
      const shade = Math.min(1, 0.83 + 0.17 * nz + 0.095 * (ny - nx))
      face(f.p, tintSide(base, Math.max(0.5, shade)))
      const facade = facades.get(f.owner)
      if (facade)
        facadePanels(b, facade, f, (p, color, layer) => {
          face(
            p.map(([x, y, z]) => [x + nx * 0.009 * layer, y + ny * 0.009 * layer, z]),
            color,
          )
        })
      const kit = installed.get(f.owner)
      if (kit && f.tag === 'roof') {
        panels(
          b,
          kit.w,
          f,
          (item, p, color, depth) => {
            const start = data.length / (STRIDE * 3)
            // A small vertical separation keeps the trim and cells depth-testable
            // on both sides of a ridge. Adjacent fragments meet at the same Z.
            face(
              p.map(([x, y, z]) => [x, y, z + 0.012 * (depth + 1)]),
              color,
            )
            const end = data.length / (STRIDE * 3)
            if (end > start)
              equipment.push(
                Object.freeze({
                  id: b.id + '/' + f.owner + '/mount/' + item.id,
                  start,
                  end,
                  footprint: depth === 0 ? Object.freeze(p.map((q) => Object.freeze(q))) : null,
                }),
              )
          },
          kit.items,
        )
      }
    }
  }
  check(data.length > 0 && box.every(Number.isFinite), 'Empty site mesh')

  return Object.freeze({
    id: e.id,
    mounts: Object.freeze(equipment),
    opaque: new Float32Array(data),
    vertexCount: data.length / STRIDE,
    surfaceCount: surfaces,
    bounds: Object.freeze(box),
    pickBounds: Object.freeze(box.map(Math.fround)),
  })
}
// Immutable snapshots reference immutable chunks. Materialize legacy packed
// streams only for consumers that explicitly request them.
function assemble(chunks, origin, building) {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  let vertexCount = 0,
    surfaceCount = 0,
    packed,
    indices
  for (const part of chunks) {
    vertexCount += part.vertexCount
    surfaceCount += part.surfaceCount
    for (let i = 0; i < 3; i++) {
      box[i] = Math.min(box[i], part.bounds[i])
      box[i + 3] = Math.max(box[i + 3], part.bounds[i + 3])
    }
  }
  check(vertexCount <= MAX_VERTICES, 'Site mesh vertex budget exceeded')
  const m = Object.freeze({
    chunks: Object.freeze(chunks),
    origin,
    building,
    bounds: Object.freeze(box),
    stride: STRIDE,
    owners: Object.freeze(chunks.map((part) => part.id)),
    vertexCount,
    surfaceCount,
    transparent: new Float32Array(),
    centers: new Float64Array(),
    get opaque() {
      if (!packed) {
        packed = new Float32Array(vertexCount * STRIDE)
        let offset = 0
        for (const part of chunks) {
          packed.set(part.opaque, offset)
          offset += part.opaque.length
        }
      }
      return packed
    },
    get triangleOwners() {
      if (!indices) {
        indices = new Uint32Array(vertexCount / 3)
        let offset = 0
        chunks.forEach((p, i) => {
          const end = offset + p.vertexCount / 3
          indices.fill(i, offset, end)
          offset = end
        })
      }
      return indices
    },
  })
  streams.set(m, chunks)
  return m
}
function validateBlock(b) {
  check(
    b.wings.length <= 32 && b.wings.every((w) => (w.footprint?.length ?? 4) <= 128),
    'Site mesh complexity budget exceeded',
  )
}
export function createSiteMeshModel(input) {
  return siteStore(input).model
}
export function siteStore(input, shareArtwork = false) {
  let current = partitionSite(input),
    known = new WeakSet(),
    full,
    scoped,
    builds = 0,
    reuses = 0,
    revision = 0
  const components = new WeakMap(),
    shells = new WeakMap(),
    wings = new WeakMap(),
    artwork = new WeakMap()
  const cache = {
    componentBuilds: 0,
    componentReuses: 0,
    inputWingBuilds: 0,
    inputWingReuses: 0,
    solidBuilds: 0,
    solidReuses: 0,
    wingBuilds: 0,
    wingReuses: 0,
  }
  function unionFor(b) {
    if (shells.has(b)) {
      cache.solidReuses++
      return shells.get(b)
    }
    const work = { previous: components.get(b), next: [], cache }
    const out = combineShells(
      b.wings,
      (w) => {
        if (wings.has(w)) {
          cache.inputWingReuses++
          return wings.get(w)
        }
        const faces = shell(w, b)
        wings.set(w, faces)
        cache.inputWingBuilds++
        return faces
      },
      work,
    )
    components.set(b, work.next)
    cache.solidBuilds++
    if (shareArtwork) shells.set(b, out)
    return out
  }
  function prepare(c) {
    if (shareArtwork) c.art = { shell: unionFor, artwork, cache }
  }
  prepare(current)
  const ext = bounds(current.base)
  const origin = Object.freeze([(ext[0] + ext[3]) / 2, (ext[1] + ext[4]) / 2, 0])
  const chunks = new WeakMap()
  const first = current.doc.buildings.length
  const regions = current.doc.overlays.filter((o) => o?.element !== undefined).map((o) => o.element)
  const terrain = [
    current.base.id,
    ...[...Object.keys(heights), 'tree'].flatMap((kind) =>
      current.doc.features.filter((f) => f.kind === kind).map((f) => f.id),
    ),
  ]
  function getChunk(e) {
    if (chunks.has(e)) return chunks.get(e)
    const part = chunkFor(e, origin, unionFor)
    chunks.set(e, part)
    return part
  }
  function complete(c) {
    check(first <= 1000, 'Site mesh complexity budget exceeded')
    const parts = []
    let total = 0
    function append(id) {
      const part = getChunk(c.get(id))
      total += part.vertexCount
      check(total <= MAX_VERTICES, 'Site mesh vertex budget exceeded')
      parts.push(part)
    }
    for (const id of terrain) append(id)
    for (const b of c.doc.buildings) {
      validateBlock(b)
      append(b.id)
    }
    return assemble(parts, origin)
  }
  function mesh({ building } = {}) {
    if (building === undefined) {
      if (full) {
        reuses++
        return full
      }
      full = complete(current)
      known.add(full)
      builds++
      return full
    }
    check(current.parts.has(building), 'Expected building scope')
    if (scoped?.building === building) {
      reuses++
      return scoped
    }
    const e = current.get(building)
    validateBlock(e.owner)
    scoped = assemble([getChunk(e)], origin, building)
    known.add(scoped)
    builds++
    return scoped
  }
  function stage(id, patch, extraElements = [], interiors) {
    const before = current
    const { next, building, changed, baseChanged } = reviseSite(
      before,
      id,
      patch,
      regions.concat(extraElements),
      interiors,
    )
    validateBlock(building)
    prepare(next)
    const { prior, matches, unchanged: sameShell } = wingDependencies(before, building)
    const detailChanges = new Set(
      building.wings.filter(
        (w) =>
          w.facade !== matches.get(w)?.facade ||
          JSON.stringify(w.facadeOpenings) !== JSON.stringify(matches.get(w)?.facadeOpenings) ||
          JSON.stringify(w.mounts) !== JSON.stringify(matches.get(w)?.mounts),
      ),
    )
    const unchanged = sameShell && !detailChanges.size
    if (components.has(prior)) components.set(building, components.get(prior))
    for (const [w, old] of matches) {
      if (wings.has(old)) wings.set(w, wings.get(old))
      const key = id + '/' + w.id,
        v = before.get(key)
      if (
        !detailChanges.has(w) &&
        artwork.has(v) &&
        prior.name === building.name &&
        JSON.stringify(old.model.equipment) === JSON.stringify(w.model.equipment)
      )
        artwork.set(next.get(key), artwork.get(v))
    }
    if (sameShell && shells.has(prior)) shells.set(building, shells.get(prior))
    if (unchanged) {
      if (chunks.has(before.get(id))) chunks.set(next.get(id), chunks.get(before.get(id)))
    }
    const part = unchanged ? null : getChunk(next.get(id))
    const ground = baseChanged ? getChunk(next.base) : null
    const candidate = unchanged
      ? full
      : full
        ? assemble(
            full.chunks.map((p) =>
              p.id === id ? part : ground && p.id === ground.id ? ground : p,
            ),
            origin,
          )
        : complete(next)
    const rebuiltBuildings = unchanged ? 0 : full ? 1 : first
    const receipt = Object.freeze({
      id,
      revision: revision + 1,
      rebuiltBuildings,
      retainedBuildings: full ? first - rebuiltBuildings : 0,
      baseChanged,
      changedAttachments: Object.freeze(changed),
      changedWings: Object.freeze(
        building.wings.filter((w) => !matches.has(w) || detailChanges.has(w)).map((w) => w.id),
      ),
      removedWings: Object.freeze(
        prior.wings.filter((w) => !building.wings.some((n) => n.id === w.id)).map((w) => w.id),
      ),
      retainedWings: [...matches.keys()].filter((w) => !detailChanges.has(w)).length,
      changedBytes: unchanged
        ? 0
        : full
          ? part.opaque.byteLength + (ground?.opaque.byteLength ?? 0)
          : candidate.vertexCount * STRIDE * 4,
    })
    return {
      next,
      receipt,
      apply() {
        check(before === current, 'Stale building edit')
        current = next
        revision++
        if (!unchanged) {
          full = candidate
          known = new WeakSet()
          known.add(full)
          builds++
          if (scoped?.building === id) scoped = undefined
          else if (scoped) known.add(scoped)
        }
        return receipt
      },
    }
  }
  function project(m, camera, width, height, o = {}) {
    const c = current,
      refs = c.refs
    check(
      known.has(m) &&
        Number.isFinite(width) &&
        Number.isFinite(height) &&
        width > 0 &&
        height > 0 &&
        width <= 32768 &&
        height <= 32768,
      'Invalid site mesh projection',
    )
    check(
      o.visibility === undefined || o.visibility === 'always',
      'Geometry preview uses always-visible overlays',
    )
    const inScope = (e) => m.building === undefined || e.owner.id === m.building
    const screen = (p) => meshScreenPoint(m, camera, p, width, height).slice(0, 2)
    const point = (e, q) => (inScope(e) ? screen(world(e, q)) : null)
    const footprints = (e) =>
      m.chunks
        .find((part) => part.id === e.owner.id)
        ?.mounts?.filter((t) => t.id === e.id && t.footprint)
        .map((t) => t.footprint.map(screen)) ?? []
    const polygon = (e) => {
      if (e.mount) return footprints(e)[0] ?? []
      if (!inScope(e)) return []
      if (e.kind === 'building') {
        const points = c.volumes
          .filter((v) => v.owner === e.owner)
          .flatMap((v) =>
            (v.a.footprint ?? quad(v)).flatMap((q) => [
              world(v, [...q, 0]),
              world(v, [...q, v.h + shape(v.a, ...q)]),
            ]),
          )
        return hull(points.map(screen))
      }
      if (e.kind === 'roof' || e.kind === 'wing') {
        const v = e.kind === 'wing' ? e : e.v
        const p = (v.a.footprint ?? quad(v)).flatMap((q) => [
          world(v, [...q, v.h + shape(v.a, ...q)]),
          ...(e.kind === 'wing' ? [world(v, [...q, 0])] : []),
        ])
        return hull(p.map(screen))
      }
      const q = quad(e),
        z = e.h
      return q.map((p) => screen(world(e, [...p, z])))
    }
    const polygons = (e) => (e.mount ? footprints(e) : [polygon(e)])
    const raw = overlays(
      c,
      refs,
      { w: width, h: height, point, polygon, polygons },
      { ...o, visibility: 'always' },
    )
    // The overlay SVG is pointer-transparent except for interactive objects.
    // Include this in generated fragments so sparse DOM replacements retain it.
    const items = Object.freeze(
      raw.items.map((item) =>
        Object.freeze({
          ...item,
          svg: item.svg.replace(
            /<(g|polygon)(?= [^>]*(?:data-attachments|data-element)=)/g,
            '<$1 pointer-events="visiblePainted"',
          ),
        }),
      ),
    )
    const layer = {
      items,
      hits: raw.hits,
      get svg() {
        return items.map((item) => item.svg).join('')
      },
    }
    const hit = (x, y) => {
      for (const m of [...layer.hits].reverse())
        if (
          m.box
            ? x >= m.box[0] && y >= m.box[1] && x <= m.box[2] && y <= m.box[3]
            : Math.hypot(m.x - x, m.y - y) <= m.radius
        )
          return { attachments: [...m.ids] }
      const pick = pickSiteMesh(m, camera, width, height, x, y)
      return pick ? { element: pick.element } : null
    }
    const head =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      width +
      '" height="' +
      height +
      '" viewBox="0 0 ' +
      width +
      ' ' +
      height +
      '" role="group" aria-label="' +
      escape(c.doc.name) +
      ' annotations"><title>' +
      escape(c.doc.name) +
      ' annotations</title>'
    return withLayers(
      {
        w: width,
        h: height,
        point: (a) => {
          const { e, q } = anchor(c, a)
          return point(e, q)
        },
        polygon: (id) => polygon(c.get(id)),
        polygons: (id) => polygons(c.get(id)),
        hit,
        clusters: structuredClone(layer.hits),
      },
      layers(head, '', layer),
    )
  }

  const updateBuilding = (id, patch) => stage(id, patch).apply()
  const interiors = new WeakMap()
  function originalApartment(id) {
    const doc = current.doc.interiors
    if (!doc || !Object.hasOwn(doc, id)) return undefined
    check(current.get(id).kind === 'apartment', 'Expected apartment')
    if (!interiors.has(doc[id])) interiors.set(doc[id], unitScene(doc[id]))
    return interiors.get(doc[id])
  }
  function editApartment(id, command) {
    const prior = originalApartment(id)
    check(prior, 'Unknown linked apartment')
    const unit = prior.edit(command),
      copy = unit.document()
    const owner = current.get(id).owner
    const receipt = stage(owner.id, { wings: owner.wings }, [], {
      ...current.doc.interiors,
      [id]: copy,
    }).apply()
    const saved = current.doc.interiors[id]
    if (saved.levels.every((l, j) => l.z === copy.levels[j].z)) interiors.set(saved, unit)
    return Object.freeze({ ...receipt, apartment: id, retained: unit.retention() })
  }
  const openApartment = apartmentOpener(() => current, originalApartment)
  const model = Object.freeze({
    mesh,
    project,
    editApartment,
    openApartment,
    ...subtreeEdits(() => current, updateBuilding),
    document: () => structuredClone(current.doc),
    stats: () => ({ builds, reuses }),
    updateBuilding,
  })
  return { model, stage, current: () => current, cacheStats: () => ({ ...cache }) }
}
