import { holesOf } from './regions.js'
import {
  rect2,
  ring,
  area,
  bounds2,
  edges,
  shared,
  intersectionArea,
  dist,
  spin,
  contains,
  mix,
} from './polygon.js'
import { valid, check, label, finite } from './geometry.js'

export const templates = {
  studio: [
    ['living', 'kitchen'],
    ['bathroom', 'entrance'],
  ],
  oneBedroom: [
    ['bedroom', 'bathroom'],
    ['living', 'kitchen'],
  ],
  twoBedroom: [
    ['bedroom', 'bedroom', 'bathroom'],
    ['living', 'kitchen'],
  ],
  family: [
    ['bedroom', 'bedroom', 'nursery', 'bathroom'],
    ['living', 'dining', 'kitchen', 'wc'],
  ],
  openPlan: [
    ['bedroom', 'bathroom', 'utility'],
    ['living', 'openKitchen'],
  ],
  penthouse: [
    ['bedroom', 'dressing', 'office', 'bathroom'],
    ['living', 'dining', 'openKitchen'],
  ],
  maisonette: [
    ['living', 'kitchen', 'stairs'],
    ['dining', 'wc', 'utility'],
  ],
  loft: [['living'], ['openKitchen', 'bathroom']],
  accessible: [
    ['bedroom', 'accessibleBath'],
    ['living', 'kitchen'],
  ],
  student: [
    ['study', 'bedroom'],
    ['kitchenette', 'shower'],
  ],
  shared: [
    ['bedroom', 'bedroom', 'bedroom'],
    ['living', 'kitchen', 'bathroom', 'wc'],
  ],
  historic: [
    ['bedroom', 'library', 'guest', 'bathroom'],
    ['living', 'dining', 'kitchen'],
  ],
}
export const balconies = [
  'cantilevered',
  'supported',
  'loggia',
  'corner',
  'french',
  'continuous',
  'enclosed',
  'roofTerrace',
  'juliet',
]
export const layouts = ['single', 'galley', 'L', 'U', 'island', 'peninsula', 'kitchenette']
export const rails = ['glass', 'metal', 'timber', 'concrete', 'masonry', 'perforated', 'horizontal']
export const fixtures = {
  sofa: [2, 0.88, 0.79],
  chair: [0.5, 0.52, 0.86],
  armchair: [0.82, 0.82, 0.9],
  stool: [0.42, 0.42, 0.55],
  bench: [1.6, 0.48, 0.5],
  table: [1.55, 0.84, 0.76],
  coffeeTable: [1, 0.52, 0.43],
  desk: [1.3, 0.65, 0.76],
  sideTable: [0.42, 0.45, 0.5],
  wardrobe: [1.6, 0.62, 2.1],
  shelf: [1.2, 0.36, 1.8],
  cabinet: [0.6, 0.6, 0.91],
  dresser: [1.1, 0.5, 0.9],
  bed: [1.55, 2, 0.56],
  singleBed: [0.94, 2, 0.56],
  bunk: [0.98, 2, 1.65],
  cot: [0.72, 1.25, 1],
  counter: [0.6, 0.6, 0.91],
  sink: [0.6, 0.6, 0.91],
  oven: [0.6, 0.6, 0.91],
  hob: [0.6, 0.6, 0.91],
  fridge: [0.65, 0.65, 2],
  dishwasher: [0.6, 0.6, 0.91],
  island: [1.6, 0.8, 0.93],
  hood: [0.6, 0.42, 0.35],
  toilet: [0.44, 0.72, 0.75],
  basin: [0.65, 0.49, 0.87],
  bath: [1.7, 0.76, 0.58],
  shower: [0.94, 0.94, 2],
  bidet: [0.4, 0.62, 0.44],
  mirror: [0.65, 0.06, 0.75],
  washer: [0.62, 0.65, 0.89],
  dryer: [0.62, 0.65, 0.89],
  basket: [0.42, 0.46, 0.6],
  radiator: [1, 0.1, 0.6],
  towelRail: [0.6, 0.1, 1.3],
  boiler: [0.7, 0.6, 1.75],
  manifold: [0.85, 0.16, 0.65],
  heatPump: [1.2, 0.6, 1.15],
  tank: [0.9, 0.9, 1.95],
  pump: [0.56, 0.36, 0.48],
  pipe: [0.12, 0.12, 2.5],
  vent: [1.3, 0.65, 0.58],
  panel: [0.6, 0.2, 0.9],
  socket: [0.09, 0.04, 0.09],
  switch: [0.09, 0.04, 0.09],
  light: [0.38, 0.38, 0.28],
  tv: [1.2, 0.08, 0.7],
  monitor: [0.52, 0.16, 0.4],
  plant: [0.45, 0.45, 1.05],
  picture: [0.9, 0.05, 0.6],
  curtain: [1.6, 0.12, 2.3],
  rug: [1.6, 1.1, 0.02],
  blind: [1.2, 0.08, 1.3],
  planter: [0.8, 0.34, 0.6],
  parasol: [1.4, 1.4, 2.1],
  grill: [0.7, 0.55, 1],
  grabRail: [0.65, 0.09, 0.08],
  ramp: [1, 1.8, 0.15],
  stairs: [1.1, 2.4, 2.75],
  rack: [0.85, 0.8, 2],
  bicycle: [1.75, 0.48, 1.05],
  bin: [0.6, 0.65, 1.2],
}
export const rooms = {
  living: ['sofa', 'plant', 'armchair', 'coffeeTable', 'tv'],
  bedroom: ['bed', 'sideTable', 'wardrobe'],
  guest: ['singleBed', 'wardrobe'],
  nursery: ['cot', 'dresser', 'rug'],
  dressing: ['wardrobe', 'dresser', 'mirror'],
  office: ['desk', 'chair', 'shelf'],
  study: ['desk', 'shelf'],
  library: ['shelf', 'armchair', 'shelf'],
  kitchen: [],
  openKitchen: [],
  kitchenette: [],
  dining: ['table', 'chair', 'chair', 'plant'],
  utility: ['washer', 'dryer', 'basket'],
  storage: ['shelf', 'cabinet'],
  laundry: ['washer', 'dryer', 'sink'],
  bathroom: ['bath', 'basin', 'toilet', 'towelRail'],
  shower: ['shower', 'basin', 'toilet'],
  wc: ['toilet', 'basin'],
  toilet: ['toilet'],
  accessibleBath: ['shower', 'grabRail', 'toilet', 'basin'],
  corridor: [],
  landing: [],
  entrance: ['bench', 'plant'],
  vestibule: ['bench'],
  stairs: ['stairs'],
  elevator: [],
  stairwell: ['stairs'],
  balcony: ['planter', 'chair', 'stool'],
  garden: ['plant', 'bench'],
  patio: ['table', 'chair'],
  winterGarden: ['plant', 'chair', 'plant'],
  boilerRoom: ['boiler', 'tank', 'pump'],
  heating: ['heatPump', 'manifold', 'tank'],
  electrical: ['panel', 'cabinet'],
  meterRoom: ['panel', 'manifold'],
  server: ['rack', 'rack', 'rack'],
  ventilation: ['vent', 'pipe'],
  bicycleStore: ['bicycle', 'bicycle'],
  parking: [],
  waste: ['bin', 'bin'],
  empty: [],
}
export function fixture(kind, id, x, y, options = {}) {
  check(Object.hasOwn(fixtures, kind), 'Unknown fixture ' + kind)
  const [width, depth, height] = fixtures[kind]
  return { kind, id, x, y, z: 0, width, depth, height, rotation: 0, ...options }
}
export function outline(item) {
  const { width: w, depth: d, rotation, x, y } = item
  return rect2(-w / 2, -d / 2, w, d).map((p) => {
    const [u, v] = spin(p, rotation)
    return [x + u, y + v]
  })
}
export function fit(room, item) {
  const p = outline(item)
  return (
    !holesOf(room).some((h) => intersectionArea(p, h) > 1e-8) &&
    p.every((q) => contains(room.polygon, q)) &&
    Math.abs(intersectionArea(p, room.polygon) - item.width * item.depth) < 1e-6
  )
}
export function furnish(room, layout = 'single', clearances = []) {
  const [x, y, w, d] = bounds2(room.polygon),
    out = [],
    omitted = []
  const put = (kind, u, v, r = 0) => {
    const item = fixture(kind, room.id + '-i' + out.length, x + u, y + v, { rotation: r })
    if (
      fit(room, item) &&
      !clearances.some((p) => intersectionArea(outline(item), p) > 1e-6) &&
      !out.some((t) => intersectionArea(outline(item), outline(t)) > 1e-6)
    ) {
      out.push(item)
      return true
    }
    return false
  }
  if (['kitchen', 'openKitchen', 'kitchenette'].includes(room.kind)) {
    check(layouts.includes(layout), 'Invalid kitchen layout')
    const appliances = ['fridge', 'sink', 'hob', 'dishwasher', 'oven', 'counter']
    const run = (len, f) => {
      for (let i = 0; i < Math.floor((len - 0.18) / 0.61); i++) {
        const kind = appliances[0] ?? 'cabinet'
        if (f(kind, i)) appliances.shift()
      }
    }
    run(layout === 'kitchenette' ? Math.min(2.1, w) : w, (k, i) =>
      put(
        k,
        0.41 + i * 0.625 + (i ? 0.011 : 0),
        room.reverseRun ? d - 0.41 : 0.41,
        room.reverseRun ? 180 : 0,
      ),
    )
    if (['L', 'U'].includes(layout))
      run(d - 0.74, (k, i) =>
        put(k, 0.39, room.reverseRun ? d - 1.05 - i * 0.625 : 1.05 + i * 0.625, -90),
      )
    if (layout === 'U')
      run(d - 0.74, (k, i) =>
        put(k, w - 0.39, room.reverseRun ? d - 1.05 - i * 0.625 : 1.05 + i * 0.625, 90),
      )
    if (layout === 'galley')
      run(w, (k, i) =>
        put(k, 0.41 + i * 0.625 + (i ? 0.011 : 0), room.reverseRun ? 0.41 : d - 0.41),
      )
    if (
      ['island', 'peninsula'].includes(layout) &&
      !put('island', layout === 'island' ? w / 2 : 0.81, d * 0.58)
    )
      omitted.push('island')
    omitted.push(...appliances)
  } else {
    for (const kind of rooms[room.kind] ?? []) {
      const [a, b] = fixtures[kind]
      if (['wardrobe', 'tv', 'towelRail', 'mirror'].includes(kind)) {
        const z = kind === 'tv' ? 1.04 : kind === 'mirror' ? 0.95 : kind === 'towelRail' ? 0.52 : 0
        const side = b / 2 + 0.085
        const options = [
          [side, d / 2, -90],
          [w - side, d / 2, 90],
          [w - side, d - a / 2 - 0.16, 90],
          [side, d - a / 2 - 0.16, -90],
        ]
        if (options.some(([u, v, r]) => put(kind, u, v, r))) {
          out.at(-1).z = z
          continue
        }
      }
      const preferred =
        kind === 'wardrobe'
          ? [[w - a / 2 - 0.09, d / 2]]
          : kind === 'tv'
            ? [
                [w / 2, d - b / 2 - 0.1],
                [w / 2, b / 2 + 0.1],
              ]
            : room.kind === 'dining' && kind === 'table'
              ? [[w / 2, d / 2]]
              : room.kind === 'dining' && kind === 'chair'
                ? [
                    [w / 2 - 1.11, d / 2],
                    [w / 2 + 1.11, d / 2],
                  ]
                : room.kind === 'living' && kind === 'coffeeTable'
                  ? [[w / 2, d / 2]]
                  : []
      if (
        ![
          ...preferred,
          [a / 2 + 0.1, b / 2 + 0.1],
          [w - a / 2 - 0.1, b / 2 + 0.1],
          [w - a / 2 - 0.1, d - b / 2 - 0.1],
          [w / 2, d / 2],
          [a / 2 + 0.1, d - b / 2 - 0.1],
          [w / 2, b / 2 + 0.1],
          [a / 2 + 0.1, d / 2],
          [w - a / 2 - 0.1, d / 2],
        ].some(([u, v]) => put(kind, u, v))
      )
        omitted.push(kind)
    }
  }
  return { ...room, items: out, omitted }
}
export function apartment(template = 'family', o = {}) {
  check(Object.hasOwn(templates, template), 'Invalid template')
  const w = o.width ?? (template === 'studio' ? 7 : 14),
    d = o.depth ?? 10,
    h = o.height ?? 2.8
  check([w, d, h].every(finite) && w >= 6 && d >= 6 && h >= 2.4, 'Invalid size')
  const hall = template === 'accessible' ? 2 : 1.55,
    depth = (d - hall) / 2
  const doc = {
    version: 3,
    id: o.id ?? 'unit',
    name: o.name ?? template,
    source: 'generated',
    levels: [],
    links: [],
    attachments: [],
    overlays: [],
  }
  const balcony = o.balcony ?? 'cantilevered'
  check(balcony === false || balconies.includes(balcony), 'Invalid balcony')
  for (let i = 0; i < (template === 'maisonette' ? 2 : 1); i++) {
    const k = 'l' + i,
      level = {
        id: k,
        name: i ? 'Upper floor' : 'Main floor',
        z: i * h,
        height: h,
        spaces: [],
        openings: [],
      }
    const [upper, lower] = i
      ? [
          ['bedroom', 'bedroom', 'stairs'],
          ['bathroom', 'study', 'wc'],
        ]
      : templates[template]
    const add = (id, kind, polygon, more = {}) => {
      const room = { id: k + '-' + id, kind, polygon, ...more }
      level.spaces.push(room)
      return room.id
    }
    const door = (kind, a, b, start, end, more = {}) =>
      level.openings.push({ id: k + '-o' + level.openings.length, kind, a, b, start, end, ...more })
    const mid = add('hall', 'corridor', rect2(0, depth, w, hall))
    door('entrance', mid, null, [0, d / 2 - 0.5], [0, d / 2 + 0.5], { swing: 'out' })
    for (const [j, row] of [upper, lower].entries()) {
      const sw = w / row.length,
        y = j ? depth + hall : 0
      row.forEach((kind, n) => {
        const x = n * sw,
          c = x + sw / 2,
          at = j ? y : depth
        const id = add((j ? 's' : 'n') + n, kind, rect2(x, y, sw, depth))
        const half = Math.min(0.48, sw * 0.36)
        door(kind === 'openKitchen' ? 'arch' : 'door', id, mid, [c - half, at], [c + half, at], {
          hinge: 'left',
          swing: j ? 'in' : 'out',
        })
        if (!i && j && !n && balcony) {
          const bw = balcony === 'continuous' ? w : Math.min(sw, 5),
            bd = ['juliet', 'french'].includes(balcony)
              ? 0.23
              : balcony === 'roofTerrace'
                ? 3.4
                : 1.9
          const poly =
            balcony === 'corner'
              ? [
                  [0, d],
                  [bw, d],
                  [bw, d + bd],
                  [-bd, d + bd],
                  [-bd, d - 3],
                  [0, d - 3],
                ]
              : rect2(0, d, bw, bd)
          const bid = add('outside', 'balcony', poly, { variant: balcony, rail: o.rail ?? 'glass' })
          const center = Math.min(bw, sw) / 2
          door('balconyDoor', id, bid, [center - half, d], [center + half, d])
        } else {
          const side = j ? d : 0
          door('window', id, null, [c - sw * 0.26, side], [c + sw * 0.26, side])
        }
      })
    }
    level.spaces = level.spaces.map((r) => {
      const clearances = level.openings
        .filter((p) => (p.a === r.id || p.b === r.id) && p.kind !== 'window')
        .map((p) => {
          const [x, y, a, b] = bounds2([p.start, p.end])
          return a ? rect2(x, y - 0.99, a, 1.98) : rect2(x - 0.99, y, 1.98, b)
        })
      if (['juliet', 'french'].includes(r.variant)) return { ...r, items: [] }
      const { reverseRun, ...result } = furnish(
        { ...r, reverseRun: r.id.startsWith(k + '-s') },
        o.kitchen ??
          (r.kind === 'openKitchen' ? 'island' : r.kind === 'kitchenette' ? 'kitchenette' : 'L'),
        clearances,
      )
      return result
    })
    doc.levels.push(level)
  }
  if (doc.levels.length === 2) doc.links.push({ a: 'l0-n2', b: 'l1-n2' })
  return doc
}
