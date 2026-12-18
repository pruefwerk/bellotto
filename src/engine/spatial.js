import { directoryOfUnits, moveInterior } from './identity.js'
import { navigation, linkedWalls } from './navigation.js'
import { describeSlab } from './slabs.js'
import { unitScene } from './unit.js'
import { compile, check, world } from './geometry.js'
import { anchor, attachIndex, references } from '../annotations/anchors.js'
import { contains, edges, shared, rect2, spin, dist } from './polygon.js'

const same = (a, b) => a.every((n, i) => Math.abs(n - b[i]) < 1e-6)
const inverse = (e, p) => {
  const [x, y] = spin([p[0] - e.owner.x, p[1] - e.owner.y], -e.owner.rotation)
  return [x - e.x, y - e.y, p[2] - e.z]
}
const polygons = (e) => e.cells ?? (e.a?.footprint ? [e.a.footprint] : [rect2(0, 0, e.w, e.d)])
import { outlines } from './layout.js'
const boundaries = (e) => outlines(e).flatMap((p) => edges(p.map((q) => world(e, [...q, 0]))))
function inside(e, p) {
  const q = inverse(e, p)
  return q[2] >= -1e-7 && q[2] <= e.h + 1e-7 && polygons(e).some((poly) => contains(poly, q))
}
const kindRank = ['fixture', 'space', 'core', 'room', 'stairs', 'basement', 'floor', 'wing']
function index(c) {
  const names = directoryOfUnits(c.doc)
  let route, walls
  const known = (id) => c.elements.has(id) || refs.some((a) => a.id === id)
  const hosts = [...c.elements.values()].filter((e) => kindRank.includes(e.kind))
  const byWing = new Map()
  for (const e of hosts) {
    const k = e.v ?? e
    if (!byWing.has(k)) byWing.set(k, [])
    byWing.get(k).push(e)
  }
  const refs = references(c.doc).map((a) => ({ ...a, position: anchor(c, a.anchor).position }))
  const beneath = (id, root) => {
    let e = c.get(id)
    while (e) {
      if (e.id === root || (e.kind === 'unitLevel' && e.floor.id === root)) return true
      e = e.parent ? c.get(e.parent) : null
    }
    return false
  }
  const rooms = ['room', 'space']
  const physical = (e) =>
    !(['room', 'stairs'].includes(e.kind) && e.v.links.some((l) => l.at === e.floor.index))
  const report = (e, p) => ({ id: e.id, kind: e.kind, local: inverse(e, p) })
  const locate = (p) => {
    check(Array.isArray(p) && p.length === 3 && p.every(Number.isFinite), 'Expected world XYZ')
    const rows = []
    for (const [v, items] of byWing) {
      const [x, y] = inverse(v, p)
      if (x < -1e-7 || x > v.w + 1e-7 || y < -1e-7 || y > v.d + 1e-7) continue
      for (const e of items) if (physical(e) && inside(e, p)) rows.push(report(e, p))
    }
    return rows.sort((a, b) => kindRank.indexOf(a.kind) - kindRank.indexOf(b.kind))
  }
  function nearest(p) {
    let best
    locate(p)
    for (const e of hosts) {
      if (e.kind !== 'room' || !physical(e)) continue
      const z = Math.max(e.z, Math.min(p[2], e.z + e.h))
      for (const [a, b] of boundaries(e)) {
        const dx = b[0] - a[0],
          dy = b[1] - a[1]
        const t = Math.max(
          0,
          Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)),
        )
        const q = [a[0] + t * dx, a[1] + t * dy, z],
          distance = Math.hypot(dist(q, p), z - p[2])
        if (!best || best.distance > distance) best = { room: e.id, point: q, distance }
      }
    }
    walls ??= linkedWalls(c)
    for (const { a, b, id, min, max } of walls) {
      const dx = b[0] - a[0],
        dy = b[1] - a[1]
      const t = Math.max(
        0,
        Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)),
      )
      const q = [a[0] + t * dx, a[1] + t * dy, Math.max(min, Math.min(max, p[2]))]
      const distance = Math.hypot(dist(q, p), q[2] - p[2])
      if (!best || best.distance > distance) best = { room: id, point: q, distance }
    }
    return best
  }
  function adjacent(id) {
    const e = c.get(id),
      es = boundaries(e)
    check(rooms.includes(e.kind), 'Expected a room')
    const rows = []
    for (const other of hosts) {
      if (e === other || other.kind !== e.kind || other.floor !== e.floor) continue
      let length = 0
      for (const [a, b] of es)
        for (const [u, v] of boundaries(other)) {
          const span = shared(a, b, u, v)
          if (span) length += dist(...span)
        }
      if (length > 1e-6) rows.push({ id: other.id, length })
    }
    return rows
  }
  function frame(id, p) {
    check(Array.isArray(p) && p.length === 3 && p.every(Number.isFinite), 'Expected XYZ')
    const host = c.get(id)
    const link = host.v?.links.find((l) => l.id === id && l.j === 0)
    check(link, 'Expected a linked apartment')
    return [host.v, link.t, host.z]
  }
  function unitToWorld(id, p) {
    const [v, t, z] = frame(id, p),
      [x, y] = spin(p, t.rotation)
    return world(v, [x + t.x, y + t.y, z - v.z + p[2]])
  }
  function worldToUnit(id, p) {
    const [v, t, z] = frame(id, p),
      [x, y] = inverse(v, p)
    return [...spin([x - t.x, y - t.y], -t.rotation), p[2] - z]
  }
  return {
    handle: (id) => {
      check(known(id), 'Unknown address')
      return names.handle(id)
    },
    address: (token) => {
      const id = names.address(token)
      return id && known(id) ? id : null
    },
    route: (a, b, options) => (route ??= navigation(c))(a, b, options),
    slab: (id) => describeSlab(c.get(id)),
    locate,
    nearestWall: nearest,
    adjacent,
    unitToWorld,
    worldToUnit,
    local: (id, p) => inverse(c.get(id), p),
    world: (id, p) => world(c.get(id), p),
    objects: (id = c.doc.id) => {
      c.get(id)
      return structuredClone(refs.filter((a) => beneath(a.anchor.element, id)))
    },
    nearby: (p, r) => {
      check(Number.isFinite(r) && r >= 0, 'Invalid radius')
      locate(p)
      return structuredClone(
        refs.filter((a) => Math.hypot(...a.position.map((n, i) => n - p[i])) <= r),
      )
    },
  }
}

function validateReferences(c) {
  const ids = new Set(c.doc.attachments.map((a) => a.id))
  for (const o of c.doc.overlays) {
    if (o.element !== undefined) c.get(o.element)
    else {
      const keys = o.via ?? (o.from !== undefined ? [o.from, o.to] : [o.attachment])
      check(
        Array.isArray(keys) && keys.length && keys.every((k) => ids.has(k)),
        'Unknown overlay attachment',
      )
    }
  }
}
export function createSpatialIndex(doc) {
  const c = compile(doc)
  attachIndex(c)
  for (const d of Object.values(c.doc.interiors ?? {})) unitScene(d)
  validateReferences(c)
  return Object.freeze(index(c))
}

// Dry run and commit produce separate validated copies. No client-owned
// document or mutable reference is retained between commands.
export function workspace(input, sceneFactory, { history = 32 } = {}) {
  check(Number.isInteger(history) && history >= 0 && history <= 256, 'Invalid history limit')
  function state(doc) {
    check(doc.version === 2, 'Expected a v2 site')
    const scene = sceneFactory(doc),
      c = compile(scene.document())
    validateReferences(c)
    let queries
    return { scene, c, query: () => (queries ??= index(c)) }
  }
  let current = state(input),
    revision = 0
  const back = [],
    forward = []
  function attempt(change, { remap = {}, expect = revision, commit = false } = {}) {
    check(expect === revision, 'Stale document revision')
    const draft = current.scene.document()
    const value = change(draft)
    check(!value?.then, 'Use a synchronous edit')
    const rows = [],
      prior = current.query().objects()
    const oldNames = directoryOfUnits(current.c.doc)
    let newNames
    try {
      newNames = directoryOfUnits(draft)
    } catch (e) {
      return { applied: false, revision, changes: [], valid: false, error: e.message }
    }
    const moved = (id) => newNames.address(oldNames.handle(id)) ?? id
    const homes = new Map(draft.attachments.map((a) => [a.id, a]))
    for (const [address, d] of Object.entries(draft.interiors ?? {}))
      for (const a of d.attachments) homes.set(address + '/attachment/' + a.id, a)
    for (const a of prior) {
      const target = homes.get(moved(a.id))
      if (Object.hasOwn(remap, a.id)) {
        const candidate = remap[a.id]
        if (Array.isArray(candidate)) {
          rows.push({ id: a.id, status: 'ambiguous', choices: structuredClone(candidate) })
          continue
        }
        if (target) target.anchor = structuredClone(candidate)
      }
      if (!target) rows.push({ id: a.id, status: 'orphaned' })
    }
    let next
    const refused = () => ({ applied: false, revision, changes: rows, valid: false })
    try {
      next = state(draft)
    } catch (e) {
      // Try each former anchor against the remaining hosts. An invalid
      // reference must not hide another orphan in the same transaction.
      try {
        const c = compile(draft)
        const recorded = new Set(rows.map((r) => r.id))
        for (const a of prior)
          if (!recorded.has(a.id)) {
            const ref = homes.get(moved(a.id)),
              prefix = moved(a.id).split('/attachment/')[0]
            const desc = ref.anchor
            const dest = a.id.includes('/attachment/')
              ? { ...desc, element: prefix + '/unit/' + desc.element }
              : desc
            try {
              anchor(c, dest)
            } catch {
              rows.push({ id: a.id, status: c.elements.has(dest.element) ? 'invalid' : 'orphaned' })
            }
          }
      } catch {}
      return { ...refused(), error: e.message }
    }
    const refs = new Map(
      next
        .query()
        .objects()
        .map((a) => [a.id, a]),
    )
    const handled = new Set(rows.map((r) => r.id))
    const blocked = rows.length > 0
    for (const old of prior)
      if (!handled.has(old.id)) {
        const nextId = moved(old.id),
          a = refs.get(nextId)
        const status = !a
          ? 'orphaned'
          : old.anchor.element !== a.anchor.element
            ? 'remapped'
            : same(old.position, a.position)
              ? 'preserved'
              : 'transformed'
        rows.push({
          id: old.id,
          ...(nextId === old.id ? {} : { nextId }),
          status,
          before: old.position,
          after: a?.position,
        })
      }
    if (blocked || rows.some((r) => r.status === 'orphaned')) return refused()
    if (commit) {
      if (history) {
        back.push(current.c.doc)
        if (back.length > history) back.shift()
      }
      forward.length = 0
      current = next
      revision++
    }
    return { applied: commit, valid: true, changes: rows, revision }
  }
  function step(from, to) {
    if (!from.length) return false
    const next = state(from.at(-1))
    to.push(current.c.doc)
    from.pop()
    current = next
    revision++
    return true
  }
  return {
    document: () => current.scene.document(),
    scene: () => current.scene,
    revision: () => revision,
    query: () => current.query(),
    preview: (fn, options) => attempt(fn, { ...options, commit: false }),
    transfer: (from, to, { placement, preview = false, expect = revision } = {}) => {
      check(expect === revision, 'Stale document revision')
      try {
        return attempt((d) => moveInterior(d, from, to, placement), { commit: !preview, expect })
      } catch (e) {
        return { applied: false, valid: false, revision, changes: [], error: e.message }
      }
    },
    transact: (fn, options) => attempt(fn, { ...options, commit: true }),
    undo: () => step(back, forward),
    redo: () => step(forward, back),
  }
}
