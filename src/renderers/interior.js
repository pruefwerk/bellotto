import { normalizeRegion, roomOverlap, holesOf } from '../engine/regions.js'
import { importVector } from '../engine/planImport.js'
import { check, valid, finite, label } from '../engine/geometry.js'
import {
  ring,
  bounds2,
  area,
  edges,
  shared,
  intersectionArea,
  dist,
  contains,
  mix,
  spin,
} from '../engine/polygon.js'
import { apartment, rooms, fixtures, fit, outline, rails, balconies } from '../engine/apartment.js'
// This metadata belongs to one validated snapshot. Only internal commands
// can use it, so callers cannot opt out of validation on raw input.
const inspections = new WeakMap()
export function inspectionWork(state) {
  return inspections.get(state)
}
function validateFixture(r, l, item) {
  check(
    Object.hasOwn(fixtures, item.kind) &&
      [item.x, item.y, item.z, item.rotation, item.width, item.depth, item.height].every(finite) &&
      Math.min(item.width, item.depth, item.height) > 0 &&
      item.z >= 0 &&
      item.z + item.height <= l.height + 1e-6,
    'Invalid fixture ' + item.id,
  )
  if (item.parts !== undefined)
    check(
      Array.isArray(item.parts) &&
        item.parts.length > 0 &&
        item.parts.length <= 96 &&
        item.parts.every(
          (p) =>
            Array.isArray(p) &&
            p.length === 7 &&
            p.slice(0, 6).every(Number.isFinite) &&
            [0, 1, 2].every((i) => p[i] >= 0 && p[i + 3] > 0 && p[i] + p[i + 3] <= 1.00000001) &&
            typeof p[6] === 'string' &&
            /^#[a-fA-F0-9]{6}$/.test(p[6]),
        ),
      'Invalid custom fixture',
    )
  check(fit(r, item), 'Outside room ' + item.id)
}
function overlaps(t, item) {
  return (
    t.z + t.height > item.z &&
    item.z + item.height > t.z &&
    intersectionArea(outline(item), outline(t)) > 1e-6
  )
}
function complete(state, conflicts, unreachable, local) {
  const warnings = []
  for (const l of state.doc.levels)
    for (const r of l.spaces) {
      for (const k of r.omitted ?? []) warnings.push(r.id + ' omitted ' + k)
      for (const [a, b] of conflicts.get(r.id)) warnings.push('Fixture overlap ' + a + ' / ' + b)
    }
  state.warnings = warnings.concat(unreachable)
  inspections.set(state, { conflicts, unreachable, local })
  return state
}
export function inspect(input) {
  const doc = structuredClone(input)
  check(
    doc.version === 3 &&
      valid(doc.id) &&
      label(doc.name) &&
      ['generated', 'measured', 'inferred', 'supplied'].includes(doc.source),
    'Invalid unit',
  )
  check(
    Array.isArray(doc.levels) && doc.levels.length && doc.levels.length <= 32,
    'Invalid level count',
  )
  const registry = new Map(),
    walls = [],
    conflicts = new Map(),
    unreachable = [],
    graph = new Map(),
    roomsById = new Map(),
    entrances = []
  const add = (id, kind, parent, data, level, host) => {
    check(valid(id) && !registry.has(id), 'Duplicate or invalid ID ' + id)
    registry.set(id, { id, kind, parent, data, level, host })
  }
  add(doc.id, 'unit', null, doc)
  const link = (a, b) => {
    check(a !== b && graph.has(a) && graph.has(b), 'Invalid connection')
    graph.get(a).add(b)
    graph.get(b).add(a)
  }
  let total = 0
  const boundaries = (r) => [r.polygon, ...holesOf(r)].flatMap(edges)
  const cover = (r, o) =>
    boundaries(r).some(([a, b]) => {
      const overlap = shared(a, b, o.start, o.end)
      return overlap && dist(...overlap) >= dist(o.start, o.end) - 1e-6
    })
  for (const l of doc.levels) {
    check(
      label(l.name) && finite(l.z) && finite(l.height) && l.height > 0 && l.spaces.length,
      'Invalid storey',
    )
    add(l.id, 'level', doc.id, l, l)
    const prev = []
    for (const r of l.spaces) {
      check(Object.hasOwn(rooms, r.kind), 'Unknown interior ' + r.kind)
      if (r.name !== undefined) check(label(r.name), 'Invalid room name')
      if (r.kind === 'balcony')
        check(rails.includes(r.rail) && balconies.includes(r.variant), 'Invalid balcony')
      const net = normalizeRegion(r)
      add(r.id, 'room', l.id, r, l, r)
      roomsById.set(r.id, r)
      graph.set(r.id, new Set())
      if (r.kind !== 'balcony') total += net
      for (const other of prev) {
        check(roomOverlap(other, r) < 1e-6, 'Rooms overlap ' + r.id + ' ' + other.id)
        for (const [a, b] of boundaries(other))
          for (const [u, v] of boundaries(r)) {
            const s = shared(a, b, u, v)
            if (s) walls.push({ a: other.id, b: r.id, start: s[0], end: s[1] })
          }
      }
      prev.push(r)
      check(
        (r.omitted ?? []).every((k) => Object.hasOwn(fixtures, k)),
        'Invalid omission',
      )
      const items = [],
        pairs = []
      conflicts.set(r.id, pairs)
      for (const item of r.items ?? []) {
        validateFixture(r, l, item)
        for (const t of items) if (overlaps(t, item)) pairs.push([t.id, item.id])
        add(item.id, 'fixture', r.id, item, l, r)
        items.push(item)
      }
    }
    const opened = []
    for (const o of l.openings) {
      check(
        [
          'door',
          'sliding',
          'entrance',
          'balconyDoor',
          'window',
          'arch',
          'skylight',
          'divider',
        ].includes(o.kind) &&
          [o.start, o.end].every((p) => Array.isArray(p) && p.length === 2 && p.every(finite)) &&
          dist(o.start, o.end) > 0.02,
        'Invalid opening',
      )
      check(
        !opened.some((t) => shared(o.start, o.end, t.start, t.end)),
        'Overlapping opening ' + o.id,
      )
      opened.push(o)
      const r = l.spaces.find((s) => s.id === o.a)
      check(r && cover(r, o), 'Opening outside wall ' + o.id)
      if (o.b !== null) {
        const b = l.spaces.find((s) => s.id === o.b)
        check(b && cover(b, o), 'Opening does not span shared wall ' + o.id)
        if (!['window', 'divider', 'skylight'].includes(o.kind)) link(o.a, o.b)
      } else if (o.kind === 'entrance') entrances.push(o.a)
      add(o.id, 'opening', r.id, o, l, r)
    }
  }
  for (const v of doc.links) link(v.a, v.b)
  function route(a, b) {
    check(graph.has(a) && graph.has(b), 'Unknown room')
    const q = [a],
      parent = new Map([[a, null]])
    for (const n of q) {
      if (n === b) {
        const out = []
        for (let p = b; p !== null; p = parent.get(p)) out.push(p)
        return out.reverse()
      }
      for (const k of graph.get(n))
        if (!parent.has(k)) {
          parent.set(k, n)
          q.push(k)
        }
    }
    return null
  }
  for (const key of graph.keys())
    if (!entrances.some((s) => route(s, key))) unreachable.push('No entrance route to ' + key)
  for (const a of doc.attachments) {
    check(label(a.object) && registry.has(a.anchor.element), 'Broken attachment')
    add(a.id, 'attachment', a.anchor.element, a)
  }
  return complete({ doc, registry, walls, graph, route, area: total }, conflicts, unreachable)
}
// Furniture edits preserve the room ring, storey limits, doors and links.
// Retain overlap decisions for pairs whose two endpoints survive unchanged.
function editFixture(state, old, command) {
  const action = command.action
  check(
    old.kind === (action === 'place' ? 'room' : 'fixture'),
    action === 'place' ? 'Expected room' : 'Expected fixture',
  )
  const room = old.host,
    items = [...(room.items ?? [])]
  const host = { ...room, items }
  const level = { ...old.level, spaces: old.level.spaces.map((r) => (r === room ? host : r)) }
  const doc = { ...state.doc, levels: state.doc.levels.map((l) => (l === old.level ? level : l)) }
  let item
  if (action === 'place') {
    item = structuredClone(command.item)
    check(valid(item?.id) && !state.registry.has(item.id), 'Duplicate or invalid ID ' + item?.id)
    items.push(item)
  } else if (action === 'remove') {
    check(!doc.attachments.some((a) => a.anchor.element === old.id), 'Occupied or invalid removal')
    items.splice(items.indexOf(old.data), 1)
  } else {
    item = { ...old.data }
    for (const k of ['x', 'y', 'z', 'rotation', 'width', 'depth', 'height'])
      if (command[k] !== undefined) item[k] = command[k]
    items[items.indexOf(old.data)] = item
  }
  const id = item?.id ?? old.id
  const prior = inspectionWork(state),
    conflicts = new Map(prior.conflicts)
  const pairs = conflicts.get(room.id).filter(([a, b]) => a !== id && b !== id)
  if (item) {
    validateFixture(host, level, item)
    const order = new Map(items.map((s, i) => [s.id, i]))
    for (const other of items)
      if (other !== item) {
        const [a, b] = order.get(other.id) < order.get(id) ? [other, item] : [item, other]
        if (overlaps(a, b)) pairs.push([a.id, b.id])
      }
    pairs.sort(([a, b], [c, d]) => order.get(b) - order.get(d) || order.get(a) - order.get(c))
  }
  conflicts.set(room.id, pairs)
  // Preserve traversal order for element queries, picking and removal checks.
  const registry = new Map()
  for (const [key, e] of state.registry) {
    if (e.kind === 'fixture' && e.host === room) continue
    if (e.kind === 'unit') registry.set(key, { ...e, data: doc })
    else if (e.level !== old.level) registry.set(key, e)
    else if (e.data === room) {
      registry.set(key, { ...e, level, data: host, host })
      for (const data of items)
        registry.set(data.id, { id: data.id, kind: 'fixture', parent: key, data, level, host })
    } else if (e.kind === 'level') registry.set(key, { ...e, level, data: level })
    else registry.set(key, { ...e, level, host: e.host === room ? host : e.host })
  }
  const local = { level: level.id, room: room.id, id, action, pairs: item ? items.length - 1 : 0 }
  return complete({ ...state, doc, registry }, conflicts, prior.unreachable, local)
}
export function edit(input, command) {
  return editState(inspect(input), command).doc
}
// Start with an immutable validated registry. Only the target level needs
// a working copy. inspect() owns the final normalization and validation.
export function editState(state, command) {
  const old = state.registry.get(command?.id)
  check(old?.level, 'Unknown edit target')
  if (['move', 'place', 'remove'].includes(command.action)) return editFixture(state, old, command)
  const level = structuredClone(old.level)
  const doc = { ...state.doc, levels: state.doc.levels.map((l) => (l === old.level ? level : l)) }
  const host = level.spaces.find((r) => r.id === old.host?.id)
  const data =
    old.kind === 'level'
      ? level
      : old.kind === 'room'
        ? host
        : old.kind === 'opening'
          ? level.openings.find((o) => o.id === old.id)
          : host?.items?.find((i) => i.id === old.id)
  const e = { ...old, data, host, level }
  if (command.action === 'levelHeight') {
    check(e.kind === 'level', 'Expected level')
    level.height = command.height
  } else if (command.action === 'finish') {
    check(e.kind === 'room', 'Expected room')
    check(
      command.kind === undefined || (command.kind === 'balcony') === (host.kind === 'balcony'),
      'Cannot change balcony topology with a finish',
    )
    if (command.kind !== undefined) host.kind = command.kind
    if (command.name !== undefined) host.name = command.name
    if (command.rail !== undefined) {
      check(host.kind === 'balcony', 'Expected balcony')
      host.rail = command.rail
    }
  } else if (command.action === 'addRoom') {
    check(e.kind === 'level', 'Expected level')
    e.data.spaces.push(structuredClone(command.room))
  } else if (command.action === 'addOpening') {
    check(e.kind === 'level', 'Expected level')
    e.data.openings.push(structuredClone(command.opening))
  } else if (command.action === 'removeOpening') {
    check(
      e.kind === 'opening' && !doc.attachments.some((a) => a.anchor.element === e.id),
      'Occupied or invalid opening',
    )
    e.level.openings = e.level.openings.filter((o) => o.id !== e.id)
  } else if (command.action === 'removeRoom') {
    check(
      e.kind === 'room' &&
        !e.data.items?.length &&
        !e.level.openings.some((o) => o.a === e.id || o.b === e.id) &&
        !doc.attachments.some((a) => a.anchor.element === e.id),
      'Occupied or connected room',
    )
    e.level.spaces = e.level.spaces.filter((r) => r.id !== e.id)
  } else if (command.action === 'reshape') {
    check(e.kind === 'room', 'Expected room')
    e.data.polygon = ring(command.polygon)
    delete e.data.profile
  } else if (command.action === 'region') {
    check(e.kind === 'room', 'Expected room')
    if (command.profile !== undefined) {
      if (command.profile === null) delete e.data.profile
      else e.data.profile = structuredClone(command.profile)
    }
    if (command.holes !== undefined) e.data.holes = structuredClone(command.holes)
  } else throw Error('Unknown edit')
  return inspect(doc)
}
export function interchange(doc) {
  const s = inspect(doc)
  return {
    type: 'FeatureCollection',
    unit: 'm',
    levels: s.doc.levels.map(({ spaces, ...data }) => data),
    id: doc.id,
    name: doc.name,
    source: doc.source,
    links: doc.links,
    attachments: doc.attachments,
    overlays: doc.overlays,
    features: s.doc.levels.flatMap((l) =>
      l.spaces.map(({ polygon, holes, ...r }) => ({
        type: 'Feature',
        properties: {
          ...r,
          level: l.id,
          ...(holes?.some((h) => !Array.isArray(h)) ? { holeProfiles: holes } : {}),
        },
        geometry: {
          type: 'Polygon',
          coordinates: [polygon, ...holesOf({ holes })].map((p) => [...p, p[0]]),
        },
      })),
    ),
  }
}
export function importPlan(input, scale = 1) {
  check(finite(scale) && scale > 0, 'Expected positive scale')
  const doc = {
    version: 3,
    id: 'unit',
    source: 'supplied',
    name: 'Imported',
    levels: [{ id: 'l0', name: 'Ground', z: 0, height: 2.8, spaces: [], openings: [] }],
    links: [],
    attachments: [],
    overlays: [],
  }
  if (typeof input === 'string') {
    doc.levels[0].spaces = importVector(input, scale)
  } else {
    check(input.type === 'FeatureCollection', 'Expected FeatureCollection')
    for (const k of ['id', 'source', 'name', 'links', 'attachments', 'overlays'])
      if (input[k] !== undefined) doc[k] = structuredClone(input[k])
    if (input.levels) doc.levels = input.levels.map((l) => ({ ...l, spaces: [] }))
    check(scale === 1, 'FeatureCollection uses local metres')
    for (const f of input.features) {
      check(
        f.geometry.type === 'Polygon' && f.geometry.coordinates.length >= 1,
        'Expected polygon rings',
      )
      const { level = 'l0', holeProfiles, ...props } = f.properties ?? {}
      const l = doc.levels.find((l) => l.id === level)
      check(l, 'Unknown level')
      l.spaces.push({
        id: 's' + l.spaces.length,
        kind: 'empty',
        items: [],
        ...props,
        polygon: f.geometry.coordinates[0],
        ...(f.geometry.coordinates.length > 1
          ? { holes: holeProfiles ?? f.geometry.coordinates.slice(1) }
          : {}),
      })
    }
  }
  return inspect(doc).doc
}
