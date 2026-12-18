// Copies the directory of buildings on a change. Each entry owns its element
// map and resolved anchors. Old projections keep their own immutable directory.
import { compile, check, bounds } from './geometry.js'
import { attachIndex, anchor } from '../annotations/anchors.js'

function directory(doc, base, volumes, parts, roots, groups, addresses) {
  const get = (id) => {
    const e =
      id === base.id
        ? base
        : typeof id === 'string'
          ? (parts.get(id.split('/', 1)[0])?.get(id) ?? roots.get(id))
          : undefined
    check(e, 'Unknown element ' + id)
    return e
  }
  const refs = { get: (id) => groups.get(addresses.get(id))?.get(id) }
  const elements = {
    *values() {
      yield base
      for (const block of parts.values()) yield* block.values()
      for (const e of roots.values()) if (e.id !== base.id) yield e
    },
  }
  return { doc, base, volumes, parts, roots, groups, addresses, get, refs, elements }
}
export function partitionSite(input) {
  const c = compile(input),
    parts = new Map(),
    roots = new Map(),
    groups = new Map(),
    addresses = new Map()
  for (const b of c.doc.buildings) parts.set(b.id, new Map())
  for (const [id, e] of c.elements) (parts.get(e.owner.id) ?? roots).set(id, e)
  for (const [id, r] of attachIndex(c)) {
    const key = r.e.owner.id ?? r.e.id
    if (!groups.has(key)) groups.set(key, new Map())
    groups.get(key).set(id, r)
    addresses.set(id, key)
  }
  return directory(c.doc, c.base, c.volumes, parts, roots, groups, addresses)
}
function resizeBase(c, volumes) {
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  function include(e) {
    const [x, y, , X, Y] = bounds(e)
    box[0] = Math.min(box[0], x)
    box[1] = Math.min(box[1], y)
    box[2] = Math.max(box[2], X)
    box[3] = Math.max(box[3], Y)
  }
  for (const v of volumes) include(v)
  for (const f of c.doc.features) include(c.get(f.id))
  const x = box[0] - 4,
    y = box[1] - 4,
    w = box[2] - x + 4,
    d = box[3] - y + 4,
    b = c.base
  return b.x === x && b.y === y && b.w === w && b.d === d ? b : { ...b, x, y, w, d }
}
export function reviseSite(c, id, patch, extraElements = [], interiors = c.doc.interiors) {
  check(c.parts.has(id), 'Unknown building')
  check(
    patch &&
      typeof patch === 'object' &&
      !Array.isArray(patch) &&
      Object.keys(patch).length > 0 &&
      Object.keys(patch).every((k) => ['name', 'x', 'y', 'rotation', 'wings'].includes(k)),
    'Invalid building patch',
  )
  const prior = c.get(id).owner
  // Reuse the canonical compiler for footprint, floor, room and surface rules.
  const sub = (dict) =>
    Object.fromEntries(Object.entries(dict ?? {}).filter(([k]) => k.startsWith(id + '/')))
  const one = compile({
    interiors: sub(interiors),
    placements: sub(c.doc.placements),
    version: 2,
    id: c.doc.id,
    name: c.doc.name,
    buildings: [{ ...prior, ...patch }],
    features: [],
    attachments: [],
    overlays: [],
  })
  one.elements.delete(c.doc.id)
  const building = one.doc.buildings[0],
    parts = new Map(c.parts)
  parts.set(id, one.elements)
  const doc = { ...c.doc, buildings: c.doc.buildings.map((b) => (b === prior ? building : b)) }
  if (interiors) doc.interiors = { ...interiors, ...one.doc.interiors }
  const volumes = []
  let emitted = false
  for (const v of c.volumes) {
    if (v.owner !== prior) volumes.push(v)
    else if (!emitted) {
      volumes.push(...one.volumes)
      emitted = true
    }
  }
  const base = resizeBase(c, volumes),
    groups = new Map(c.groups)
  const next = directory(doc, base, volumes, parts, c.roots, groups, c.addresses)
  for (const key of Object.keys(doc.interiors ?? {}))
    check(next.get(key).kind === 'apartment', 'Expected apartment')
  for (const p of doc.passages ?? []) {
    next.get(p.from)
    next.get(p.to)
  }
  for (const e of extraElements) next.get(e)
  const changed = []
  for (const key of base === c.base ? [id] : [id, base.id]) {
    const refs = new Map()
    for (const [aid, { a }] of c.groups.get(key) ?? []) {
      refs.set(aid, { ...anchor(next, a.anchor), a })
      changed.push(aid)
    }
    groups.set(key, refs)
  }
  return { next, building, changed, baseChanged: base !== c.base }
}

// These are the only fields consumed by shell(). Floor and room metadata do
// not change the exterior. Keep comparison structural and independent of IDs
// supplied by display names or client-side revision counters.
export function wingDependencies(previous, next) {
  const prior = previous.get(next.id).owner
  const stable = prior.x === next.x && prior.y === next.y && prior.rotation === next.rotation
  const matches = new Map()
  const signature = (w) =>
    JSON.stringify([
      w.x,
      w.y,
      w.z,
      w.width,
      w.depth,
      w.pitch,
      w.roof,
      w.roofAxis,
      w.footprint,
      w.roofCuts,
      w.model.floors.map((f) => [f.height ?? 3, f.plate]),
    ])
  const byId = new Map(prior.wings.map((w) => [w.id, w]))
  if (stable)
    for (const w of next.wings) {
      const old = byId.get(w.id)
      if (old && signature(old) === signature(w)) matches.set(w, old)
    }
  const unchanged =
    prior.wings.length === next.wings.length &&
    next.wings.every((w, i) => matches.get(w) === prior.wings[i])
  return { prior, matches, unchanged }
}
export function subtreeEdits(current, update) {
  function changed(value, patch, allowed) {
    check(
      patch &&
        typeof patch === 'object' &&
        !Array.isArray(patch) &&
        Object.keys(patch).length &&
        Object.keys(patch).every((k) => allowed.includes(k)),
      'Invalid subtree patch',
    )
    const next = { ...value, ...patch }
    if ('height' in patch) delete next.heightSource
    return next
  }
  function replace(items, id, change) {
    const i = items.findIndex((v) => v.id === id)
    check(i >= 0, 'Unknown subtree target ' + id)
    const copy = items.slice()
    copy[i] = change(items[i])
    return copy
  }
  function wing(id, wid, change) {
    const c = current()
    check(c.parts.has(id), 'Unknown building')
    return update(id, { wings: replace(c.get(id).owner.wings, wid, change) })
  }
  function floor(id, wid, fid, change) {
    return wing(id, wid, (w) => ({
      ...w,
      model: { ...w.model, floors: replace(w.model.floors, fid, change) },
    }))
  }
  return {
    updateWing: (id, wid, patch) =>
      wing(id, wid, (w) =>
        changed(w, patch, [
          'x',
          'y',
          'z',
          'width',
          'depth',
          'pitch',
          'profile',
          'tolerance',
          'footprint',
          'roofAxis',
          'roof',
          'model',
          'facade',
          'facadeOpenings',
          'mounts',
          'roofCuts',
          'basementVoids',
          'basements',
          'cores',
        ]),
      ),
    updateFloor: (id, wid, fid, patch) =>
      floor(id, wid, fid, (f) => changed(f, patch, ['name', 'rooms', 'height', 'plate', 'voids'])),
    updateRoom: (id, wid, fid, rid, patch) =>
      floor(id, wid, fid, (f) => ({
        ...f,
        rooms: replace(f.rooms, rid, (r) =>
          changed(r, patch, ['name', 'kind', 'apartment', 'items']),
        ),
      })),
  }
}
