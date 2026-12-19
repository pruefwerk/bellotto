import { profileGeometry } from './regions.js'
import { validateFacade } from '../renderers/facade.js'
import { directoryOfUnits } from './identity.js'
import { prepareSlab } from './slabs.js'
import { building, normalize, catalog } from './model.js'
import { roofLayout } from '../renderers/equipment.js'
import {
  arrange,
  circulation,
  registerInteriors,
  stack,
  divide,
  restrict,
  plate,
} from './layout.js'
import { spin, ring, bounds2 } from './polygon.js'
export const forms = {
  rectangle: [[0, 0, 24, 14]],
  L: [
    [0, 0, 26, 10],
    [0, 10, 10, 14],
  ],
  U: [
    [0, 0, 30, 9],
    [0, 9, 9, 16],
    [21, 9, 9, 16],
  ],
  H: [
    [0, 0, 9, 28],
    [21, 0, 9, 28],
    [9, 9, 12, 9],
  ],
  T: [
    [0, 0, 30, 10],
    [10, 10, 10, 16],
  ],
  courtyard: [
    [0, 0, 36, 9],
    [0, 9, 9, 16],
    [27, 9, 9, 16],
    [0, 25, 36, 9],
  ],
  stepped: [
    [0, 0, 25, 18, 0, 2],
    [4, 2, 21, 14, 6, 2],
    [8, 4, 17, 10, 12, 1],
  ],
  tower: [
    [0, 0, 27, 19, 0, 2],
    [6, 3, 14, 12, 6, 7],
  ],
  connected: [
    [0, 0, 12, 22],
    [22, 0, 12, 22],
    [12, 8, 10, 6, 0, 1],
  ],
  row: Array.from({ length: 5 }, (_, i) => [i * 7, 0, 7, 13, 0, 2]),
  hall: [
    [0, 0, 31, 20, 0, 1],
    [31, 6, 9, 14, 0, 2],
  ],
  mixed: [
    [0, 0, 24, 10],
    [0, 10, 10, 12, 0, 2],
    [24, 0, 11, 16, 0, 5],
  ],
}
export const roofs = [
  ...catalog.roofs,
  'halfHip',
  'mansard',
  'shed',
  'butterfly',
  'sawtooth',
  'green',
]
export const styles = Object.freeze([
  ...catalog.styles,
  'wireframe',
  'clay',
  'sketch',
  'minimal',
  'night',
  'industrial',
  'ink',
  'storybook',
  'technical',
  'watercolor',
  'fresco',
])
export const views = [
  'site',
  'plan',
  'elevation',
  'section',
  'apartment',
  'floor',
  'exploded',
  'cutaway',
  'site-exploded',
]
export function check(ok, msg) {
  if (!ok) throw Error(msg)
}
export const finite = (x) => Number.isFinite(x) && Math.abs(x) <= 100000
export const valid = (k) => typeof k === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,62}$/.test(k)
export const color = (c) => typeof c === 'string' && /^#[a-fA-F0-9]{6}$/.test(c)
export const label = (s) =>
  typeof s === 'string' &&
  s.trim().length > 0 &&
  s.length <= 100 &&
  !/[\x00-\x1f\p{Cs}\ufffe\uffff]/u.test(s)
export function block(id, form = 'rectangle', o = {}) {
  check(Object.hasOwn(forms, form) && valid(id), 'Invalid block')
  return {
    id,
    name: o.name ?? id,
    x: o.x ?? 0,
    y: o.y ?? 0,
    rotation: o.rotation ?? 0,
    wings: forms[form].map(([x, y, width, depth, z = 0, height], i) => {
      const model = building(o.type ?? 'residential', height ?? o.floors ?? 3)
      model.basement = z === 0
      if (z) model.equipment = model.equipment.filter((k) => k !== 'tanks')
      const buried = ['stepped', 'tower'].includes(form) && i < forms[form].length - 1
      if (buried) model.equipment = []
      return {
        id: 'w' + i,
        x,
        y,
        z,
        width,
        depth,
        pitch: o.pitch ?? 27,
        ...(o.roofAxis !== undefined ? { roofAxis: o.roofAxis } : {}),
        roof: buried ? 'flat' : (o.roof ?? (form === 'hall' ? 'sawtooth' : model.roof)),
        model,
      }
    }),
  }
}
export function site(buildings = [], name = 'North Park') {
  return { version: 2, id: 'site', name, buildings, features: [], attachments: [], overlays: [] }
}
export function upgrade(model) {
  const b = block('main')
  b.wings[0].model = structuredClone(model)
  b.wings[0].roof = model.roof
  return site([b], model.name)
}
export function rotate(x, y, r) {
  return r === 90
    ? [-y, x]
    : r === 180
      ? [-x, -y]
      : r === 270
        ? [y, -x]
        : r === 0
          ? [x, y]
          : spin([x, y], r)
}
export function world(e, [x, y, z]) {
  const [u, v] = rotate(e.x + x, e.y + y, e.owner.rotation)
  return [u + e.owner.x, v + e.owner.y, e.z + z]
}
export function bounds(e) {
  if (e.owner.rotation % 90) {
    const [x, y, w, d] = bounds2(
      [
        [0, 0],
        [e.w, 0],
        [0, e.d],
        [e.w, e.d],
      ].map((q) => world(e, [...q, 0])),
    )
    return [x, y, e.z, x + w, y + d, e.z + e.h]
  }
  const [a, b, z] = world(e, [0, 0, 0]),
    [c, d] = world(e, [e.w, e.d, 0])
  return [Math.min(a, c), Math.min(b, d), z, Math.max(a, c), Math.max(b, d), z + e.h]
}
export function shape(w, x, y) {
  const last = w.model?.floors?.at(-1)?.plate
  const [x0, y0, width, depth] = last ? bounds2(last) : [0, 0, w.width, w.depth]
  const alongY = w.roofAxis === 'y',
    u = alongY ? (y - y0) / depth : (x - x0) / width,
    v = alongY ? (x - x0) / width : (y - y0) / depth,
    t = Math.min(1, 2 * u, 2 - 2 * u),
    s = 1 - Math.abs(2 * v - 1)
  const rise = Math.min(8, (alongY ? width : depth) * 0.5 * Math.tan((w.pitch * Math.PI) / 180))
  switch (w.roof) {
    case 'gabled':
      return rise * s
    case 'pitched':
      return rise * Math.min(s, t * 2)
    case 'halfHip':
      return rise * Math.min(s, 0.55 + t)
    case 'mansard':
      return rise * Math.min(1, s * 2, t * 3)
    case 'shed':
      return rise * (1 - v)
    case 'butterfly':
      return rise * (1 - s)
    case 'sawtooth':
      return rise * 0.41 * (1 - Math.abs(((v * 3) % 1) - 0.68) / ((v * 3) % 1 < 0.68 ? 0.68 : 0.32))
    default:
      return 0
  }
}
export function compile(input) {
  const doc = structuredClone(input.version === 1 ? upgrade(input) : input)
  check(
    doc.version === 2 &&
      label(doc.name) &&
      valid(doc.id) &&
      Array.isArray(doc.buildings) &&
      doc.buildings.length,
    'Invalid site',
  )
  for (const key of Object.keys(doc.placements ?? {}))
    check(Object.hasOwn(doc.interiors ?? {}, key), 'Orphan apartment placement')
  directoryOfUnits(doc)
  const elements = new Map(),
    volumes = []
  function add(id, kind, parent, owner, x, y, z, w, d, h, extra = {}) {
    check(!elements.has(id), 'Duplicate element ' + id)
    const e = { id, kind, parent, owner, x, y, z, w, d, h, ...extra }
    elements.set(id, e)
    return e
  }
  const root = { x: 0, y: 0, rotation: 0 }
  const base = add(doc.id, 'site', null, root, 0, 0, 0, 0, 0, 0)
  for (const b of doc.buildings) {
    check(
      valid(b.id) &&
        label(b.name) &&
        [b.x, b.y].every(finite) &&
        finite(b.rotation) &&
        Array.isArray(b.wings) &&
        b.wings.length,
      'Invalid building',
    )
    const house = add(b.id, 'building', base.id, b, 0, 0, 0, 0, 0, 0)
    for (const a of b.wings) {
      if (a.profile) a.footprint = profileGeometry(a.profile, a.tolerance).polygon
      if (a.footprint !== undefined) {
        a.footprint = ring(a.footprint)
        check(
          bounds2(a.footprint).every((n, i) => Math.abs(n - [0, 0, a.width, a.depth][i]) < 1e-6),
          'Footprint must cover wing bounds',
        )
      }
      check(a.facade === undefined || typeof a.facade === 'boolean', 'Invalid facade flag')
      check(
        a.roofAxis === undefined || a.roofAxis === 'x' || a.roofAxis === 'y',
        'Invalid roof axis',
      )
      check(
        valid(a.id) &&
          [a.x, a.y, a.z, a.width, a.depth, a.pitch].every(finite) &&
          a.width >= 4 &&
          a.depth >= 4 &&
          a.pitch >= 5 &&
          a.pitch <= 65 &&
          roofs.includes(a.roof),
        'Invalid wing',
      )
      const key = b.id + '/' + a.id,
        links = arrange(a, key, doc),
        model = normalize(a.model)
      const v = add(key, 'wing', b.id, b, a.x, a.y, a.z, a.width, a.depth, stack(model.floors), {
        a,
        model,
        links,
      })
      volumes.push(v)
      const sub = (suffix, kind, z, h) =>
        add(key + '/' + suffix, kind, key, b, a.x, a.y, z, v.w, v.d, h, { v })
      validateFacade(a)
      const top = v.z + v.h
      if (a.mounts !== undefined || a.roofCuts)
        for (const m of roofLayout(a)) {
          add(
            key + '/mount/' + m.id,
            'mount',
            key + '/roof',
            b,
            a.x + m.x,
            a.y + m.y,
            top + shape(a, m.x, m.y) + (m.height ?? 0),
            0,
            0,
            0,
            { v, mount: m },
          )
        }
      sub('roof', 'roof', top, 0)
      for (const k of model.equipment)
        sub('equipment/' + k, 'equipment', k === 'tanks' ? v.z - 3 : top, 0)
      if (a.basements !== undefined)
        check(
          model.basement &&
            Array.isArray(a.basements) &&
            a.basements.length > 0 &&
            a.basements.length <= 16 &&
            a.basements.every((h) => Number.isFinite(h) && h >= 1.8 && h <= 20),
          'Invalid basement heights',
        )
      if (a.basementVoids !== undefined)
        check(
          model.basement &&
            Array.isArray(a.basementVoids) &&
            a.basementVoids.length <= (a.basements?.length ?? 1) &&
            a.basementVoids.every(Array.isArray),
          'Invalid basement void list',
        )
      circulation(v, doc, add)
      let depth = v.z
      if (model.basement)
        for (const [i, h] of (a.basements ?? [3]).entries()) {
          depth -= h
          const e = sub(i ? 'basement' + (i + 1) : 'basement', 'basement', depth, h)
          e.index = -1 - i
          if (a.footprint) e.cells = [a.footprint]
          prepareSlab(
            v,
            e,
            a.basementVoids?.[i] ? { voids: a.basementVoids[i] } : null,
            plate(a),
            doc,
          )
        }
      model.floors.forEach((f, i) => {
        const height = f.height ?? 3
        const floor = sub('floor/' + f.id, 'floor', v.z + stack(model.floors.slice(0, i)), height)
        floor.index = i
        if (a.footprint || f.plate) floor.cells = [plate(a, f)]
        const available = prepareSlab(v, floor, f, plate(a, f), doc)
        const cut = available || floor.cells ? divide(plate(a, f), f.rooms.length, available) : null
        const apartments = new Map()
        for (const room of f.rooms)
          if (room.apartment !== undefined) {
            check(valid(room.apartment), 'Invalid apartment id')
            if (!apartments.has(room.apartment))
              apartments.set(
                room.apartment,
                add(
                  floor.id + '/apartment/' + room.apartment,
                  'apartment',
                  floor.id,
                  b,
                  v.x,
                  v.y,
                  floor.z,
                  0,
                  0,
                  height,
                  { v, floor, members: [] },
                ),
              )
          }
        const n = f.rooms.length,
          cols = Math.ceil(n / 2),
          rows = Math.ceil(n / cols)
        restrict(
          add(
            floor.id + '/stairs',
            'stairs',
            floor.id,
            b,
            v.x + v.w * 0.86,
            v.y,
            floor.z,
            v.w * 0.14,
            v.d,
            height,
            { v, floor },
          ),
          cut?.stairs,
          v,
        )
        f.rooms.forEach((r, j) => {
          const row = Math.floor(j / cols),
            rw = (v.w * 0.86) / Math.min(cols, n - row * cols),
            rd = v.d / rows
          const apartment = apartments.get(r.apartment)
          const room = add(
            floor.id + '/room/' + r.id,
            'room',
            apartment?.id ?? floor.id,
            b,
            v.x + (j % cols) * rw,
            v.y + row * rd,
            floor.z,
            rw,
            rd,
            height,
            { v, floor, j, n, room: r },
          )
          restrict(room, cut?.rooms[j], v)
          if (apartment) {
            apartment.members.push(room)
            const a = apartment.members
            apartment.x = Math.min(...a.map((m) => m.x))
            apartment.y = Math.min(...a.map((m) => m.y))
            apartment.w = Math.max(...a.map((m) => m.x + m.w)) - apartment.x
            apartment.d = Math.max(...a.map((m) => m.y + m.d)) - apartment.y
            if (cut)
              apartment.cells = a.flatMap((m) =>
                m.cells.map((p) =>
                  p.map(([x, y]) => [x + m.x - apartment.x, y + m.y - apartment.y]),
                ),
              )
          }
          for (const [side, x, y, w, d, z, h] of [
            ['north', 0, 0, rw, 0, 0, 3],
            ['south', 0, rd, rw, 0, 0, 3],
            ['east', rw, 0, 0, rd, 0, 3],
            ['west', 0, 0, 0, rd, 0, 3],
            ['ceiling', 0, 0, rw, rd, 3, 0],
            ['floor', 0, 0, rw, rd, 0, 0],
            ['window', rw * 0.25, 0, rw * 0.5, 0, 1, 1.3],
            ['door', rw * 0.4, rd, rw * 0.2, 0, 0, 2.1],
          ])
            add(
              room.id + '/' + side,
              'surface',
              room.id,
              b,
              room.x + (x / rw) * room.w,
              room.y + (y / rd) * room.d,
              room.z + (z === 3 ? height : z),
              w === rw ? room.w : w,
              d === rd ? room.d : d,
              h === 3 ? height : Math.max(0, Math.min(h, height - z)),
              { v, floor, host: room, side },
            )
        })
        registerInteriors(doc, add, v, floor)
      })
    }
    const parts = volumes.filter((v) => v.owner === b)
    house.x = Math.min(...parts.map((v) => v.x))
    house.y = Math.min(...parts.map((v) => v.y))
    house.w = Math.max(...parts.map((v) => v.x + v.w)) - house.x
    house.d = Math.max(...parts.map((v) => v.y + v.d)) - house.y
    house.h = Math.max(...parts.map((v) => v.z + v.h))
  }
  for (const id of Object.keys(doc.interiors ?? {}))
    check(elements.get(id)?.kind === 'apartment', 'Unknown linked apartment ' + id)
  check(
    Array.isArray(doc.features) && Array.isArray(doc.attachments) && Array.isArray(doc.overlays),
    'Expected site collections',
  )
  for (const f of doc.features) {
    check(
      valid(f.id) &&
        ['road', 'path', 'parking', 'lawn', 'tree', 'water'].includes(f.kind) &&
        [f.x, f.y, f.width, f.depth].every(finite) &&
        f.width > 0 &&
        f.depth > 0,
      'Invalid site feature',
    )
    add(f.id, f.kind, base.id, root, f.x, f.y, 0, f.width, f.depth, 0)
  }
  const boxes = [...volumes, ...doc.features.map((f) => elements.get(f.id))].map(bounds)
  base.x = Math.min(...boxes.map((v) => v[0])) - 4
  base.y = Math.min(...boxes.map((v) => v[1])) - 4
  base.w = Math.max(...boxes.map((v) => v[3])) - base.x + 4
  base.d = Math.max(...boxes.map((v) => v[4])) - base.y + 4
  const get = (id) => {
    check(elements.has(id), 'Unknown element ' + id)
    return elements.get(id)
  }
  check(
    doc.passages === undefined || (Array.isArray(doc.passages) && doc.passages.length <= 4096),
    'Invalid passage list',
  )
  for (const p of doc.passages ?? []) {
    check(
      p.from !== p.to &&
        [p.from, p.to].every((id) =>
          ['floor', 'basement', 'space', 'room', 'stairs'].includes(get(id).kind),
        ),
      'Invalid passage',
    )
  }
  return { doc, volumes, elements, base, get }
}
