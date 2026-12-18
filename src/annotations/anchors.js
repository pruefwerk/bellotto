import { subtractCells } from '../engine/slabs.js'
import { unitScene } from '../engine/unit.js'
import { localPoint } from '../engine/layout.js'
const units = new WeakMap()
import { cellAnchor } from '../engine/layout.js'
import { contains, triangles, rect2, area } from '../engine/polygon.js'
import { check, finite, world, shape, valid, label } from '../engine/geometry.js'
export function anchor(c, a) {
  check(a && typeof a === 'object', 'Missing anchor')
  const e = c.get(a.element),
    mode = a.mode ?? 'semantic'
  if (e.link) {
    if (!units.has(e.unit)) units.set(e.unit, unitScene(e.unit))
    const { position: p } = units.get(e.unit).resolve({ ...a, element: e.localId })
    const [x, y] = localPoint(e.link.t, p)
    const q = [x + e.v.x - e.x, y + e.v.y - e.y, e.floor.z + p[2] - e.unit.levels[e.link.j].z - e.z]
    return { e, q, position: world(e, q), mode }
  }
  const unit = (v) => finite(v) && v >= 0 && v <= 1
  let q = [e.w / 2, e.d / 2, e.h / 2]
  if (mode === 'named') {
    const locations = {
      center: q,
      entrance: [e.w / 2, e.d, 0],
      landing: q,
      'ceiling-center': [e.w / 2, e.d / 2, e.h],
      'floor-center': [e.w / 2, e.d / 2, 0],
      'north-wall': [e.w / 2, 0, e.h / 2],
      'south-wall': [e.w / 2, e.d, e.h / 2],
      'east-wall': [e.w, e.d / 2, e.h / 2],
      'west-wall': [0, e.d / 2, e.h / 2],
      'roof-ridge': [e.w / 2, e.d / 2, e.h],
    }
    check(Object.hasOwn(locations, a.name), 'Unknown named anchor')
    q = locations[a.name]
  } else if (mode === 'relative' || mode === 'local') {
    const coords = [a.x, a.y, a.z],
      extent = [e.w, e.d, e.h]
    check(
      coords.every((k, i) =>
        mode === 'relative' ? unit(k) : finite(k) && k >= 0 && k <= extent[i],
      ),
      'Anchor outside element',
    )
    q = coords.map((k, i) => (mode === 'relative' ? k * extent[i] : k))
  } else if (mode === 'surface') {
    const { u, v, offset = 0 } = a
    check(
      unit(u) && unit(v) && finite(offset) && ['surface', 'roof'].includes(e.kind),
      'Invalid surface anchor',
    )
    q =
      e.h === 0
        ? [u * e.w, v * e.d, offset]
        : e.w === 0
          ? [offset * (e.side === 'west' ? -1 : 1), u * e.d, v * e.h]
          : [u * e.w, offset * (['north', 'window'].includes(e.side) ? -1 : 1), v * e.h]
  } else check(mode === 'semantic', 'Invalid anchor mode')
  const p =
    e.kind === 'wing'
      ? e.a.footprint
      : e.kind === 'roof'
        ? (e.v.model.floors.at(-1)?.plate ?? e.v.a.footprint)
        : null
  if (p && !contains(p, q)) {
    check(mode === 'semantic', 'Outside footprint')
    const t = triangles(p)[0]
    for (let i = 0; i < 2; i++) q[i] = t.reduce((n, a) => n + a[i], 0) / 3
  }
  q = cellAnchor(e, q, mode)
  if (e.kind === 'roof' && e.v.a.roofCuts?.some((h) => contains(h.polygon, q))) {
    check(mode === 'semantic', 'Anchor inside roof cut')
    const cells = subtractCells(
      triangles(p ?? rect2(0, 0, e.w, e.d)),
      e.v.a.roofCuts.map((h) => h.polygon),
    )
    const cell = cells.sort((a, b) => area(b) - area(a))[0]
    check(cell, 'No occupied roof surface')
    for (let i = 0; i < 2; i++) q[i] = cell.reduce((n, a) => n + a[i], 0) / cell.length
  }
  if (e.kind === 'roof') q[2] += shape(e.v.a, q[0], q[1])
  return { e, q, position: world(e, q), mode }
}
export function attachIndex(c) {
  const map = new Map()
  for (const a of c.doc.attachments) {
    check(
      valid(a.id) && !map.has(a.id) && !c.elements.has(a.id) && label(a.object),
      'Invalid or duplicate attachment',
    )
    map.set(a.id, { ...anchor(c, a.anchor), a })
  }
  return map
}
// A linked attachment has one public address irrespective of the view.
export function references(doc) {
  const records = doc.attachments.slice()
  for (const [key, d] of Object.entries(doc.interiors ?? {}))
    for (const a of d.attachments) {
      const anchor = { ...a.anchor, element: key + '/unit/' + a.anchor.element }
      records.push({ ...a, id: key + '/attachment/' + a.id, anchor })
    }
  return records
}
export function removal(c, id) {
  c.get(id)
  const ids = new Set([id]),
    children = new Map()
  for (const e of c.elements.values()) {
    if (!children.has(e.parent)) children.set(e.parent, [])
    children.get(e.parent).push(e.id)
    // Upper levels have both a logical apartment and a physical storey.
    if (e.kind === 'unitLevel' && e.link.j > 0) {
      if (!children.has(e.floor.id)) children.set(e.floor.id, [])
      children.get(e.floor.id).push(e.id)
    }
  }
  for (const parent of ids) for (const child of children.get(parent) ?? []) ids.add(child)
  const affected = references(c.doc).filter((a) => ids.has(a.anchor.element))
  const linked =
    Object.keys(c.doc.interiors ?? {}).some((k) => ids.has(k)) ||
    [...ids].some((k) => c.get(k).kind === 'unitLevel') ||
    c.doc.overlays.some((o) => ids.has(o.element)) ||
    (c.doc.passages ?? []).some((p) => ids.has(p.from) || ids.has(p.to))
  return {
    element: id,
    descendants: ids.size - 1,
    attachments: affected.map((a) => a.id),
    objects: [...new Set(affected.map((a) => a.object))],
    hasDependencies: linked || affected.length > 0,
  }
}

// Group site-owned records once per snapshot. Only exact linked addresses
// carry unit-local IDs. The generated plan's coarse rooms are separate hosts.
function apartmentRecords(doc, presentation) {
  const groups = new Map(),
    owners = new Map()
  const group = (element) => {
    if (typeof element !== 'string') return
    const split = element.lastIndexOf('/unit/')
    const key = Object.hasOwn(doc.interiors, element)
      ? element
      : split < 0
        ? null
        : element.slice(0, split)
    if (!key || !Object.hasOwn(doc.interiors, key)) return
    if (!groups.has(key)) groups.set(key, { attachments: [], overlays: [] })
    return groups.get(key)
  }
  for (const a of doc.attachments) {
    const g = group(a.anchor.element)
    if (g) {
      g.attachments.push(a)
      owners.set(a.id, g)
    }
  }
  for (const o of presentation) {
    if (['region', 'boundary', 'highlight', 'heatmap'].includes(o.type)) {
      group(o.element)?.overlays.push(o)
    } else if (['path', 'dimension', 'connection'].includes(o.type)) {
      const ids = o.via ?? [o.from, o.to]
      const g = owners.get(ids[0])
      // A partial path would invent a connection through an absent device.
      if (g && ids.every((id) => owners.get(id) === g)) g.overlays.push(o)
    } else owners.get(o.attachment)?.overlays.push(o)
  }
  return groups
}
function apartmentSnapshot(c, key, base, records) {
  const doc = base.document(),
    prefix = key + '/unit/'
  const local = (element) => (element === key ? doc.id : element.slice(prefix.length))
  const occupied = new Set(base.elements().map((e) => e.id)),
    aliases = new Map()
  const reserved = new Set(records.attachments.map((a) => a.id))
  let serial = 0
  for (const a of records.attachments) {
    let id = a.id
    // Local geometry, openings and annotations share one ID namespace.
    if (occupied.has(id)) {
      do {
        id = 'site_' + ++serial + '_' + a.id
        id = id.slice(0, 63)
      } while (occupied.has(id) || reserved.has(id))
    }
    occupied.add(id)
    aliases.set(a.id, id)
    let target = { ...a.anchor, element: local(a.anchor.element) }
    if (a.anchor.element === key) {
      // A coarse slot and its linked plan have different extents. Express
      // slot placement relative to the bounds of the entry level.
      const e = c.get(key),
        { q } = c.refs?.get(a.id) ?? anchor(c, a.anchor)
      target = {
        element: doc.levels[0].id,
        mode: 'relative',
        x: q[0] / e.w,
        y: q[1] / e.d,
        z: q[2] / e.h,
      }
    }
    doc.attachments.push({ ...a, id, anchor: target, siteAttachmentId: a.id })
  }
  doc.overlays ??= []
  for (const item of records.overlays) {
    const o = { ...item }
    if (o.element !== undefined) o.element = local(o.element)
    if (o.attachment !== undefined) o.attachment = aliases.get(o.attachment)
    if (o.via) o.via = o.via.map((id) => aliases.get(id))
    if (o.from !== undefined) {
      o.from = aliases.get(o.from)
      o.to = aliases.get(o.to)
    }
    doc.overlays.push(o)
  }
  return unitScene(doc)
}

// Keep the owner's editable unit and the combined read snapshot separate.
// A preview can supply a newer overlay presentation without mutating its model.
export function apartmentOpener(current, original, presentation) {
  let source, items, revision, groups, cache
  return (id, { inherit = true } = {}) => {
    const base = original(id)
    if (!base || !inherit) return base
    const c = current(),
      next = presentation?.(),
      overlays = next?.items ?? c.doc.overlays
    if (c !== source || items !== overlays || revision !== next?.revision) {
      groups = apartmentRecords(c.doc, overlays)
      cache = new Map()
      source = c
      items = overlays
      revision = next?.revision
    }
    const records = groups.get(id)
    if (!records) return base
    if (!cache.has(id)) cache.set(id, apartmentSnapshot(c, id, base, records))
    return cache.get(id)
  }
}
