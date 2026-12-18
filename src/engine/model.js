const programs = {
  residential: ['living', 'dining', 'bedroom'],
  office: ['workspace', 'meeting', 'workspace'],
  school: ['classroom', 'library', 'classroom'],
  hospital: ['ward', 'clinic', 'ward'],
  industrial: ['production', 'storage', 'workshop'],
}
const defaults = {
  living: ['plant', 'sofa', 'light'],
  dining: ['dining', 'plant'],
  bedroom: ['bed', 'light', 'cabinet'],
  workspace: ['desk', 'desk', 'plant'],
  meeting: ['plant', 'dining', 'board'],
  classroom: ['board', 'desk', 'desk'],
  library: ['shelf', 'shelf', 'desk'],
  ward: ['bed', 'monitor', 'bed'],
  clinic: ['cabinet', 'bed', 'monitor'],
  production: ['machine', 'machine'],
  storage: ['shelf', 'crate', 'crate'],
  workshop: ['desk', 'machine', 'cabinet'],
  kitchen: ['cabinet', 'cabinet', 'dining'],
  bathroom: ['basin', 'bath'],
  empty: [],
}
export const catalog = Object.freeze({
  types: Object.keys(programs),
  rooms: Object.keys(defaults),
  furniture: [...new Set(Object.values(defaults).flat())],
  roofs: ['pitched', 'flat', 'gabled', 'terrace'],
  equipment: ['solar', 'heatPump', 'ventilation', 'tanks'],
  styles: ['siteframe', 'sandstone', 'blueprint', 'graphite'],
  views: ['section', 'apartment', 'exploded'],
})
Object.values(catalog).forEach(Object.freeze)
export const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
export function building(type = 'residential', count = 3) {
  if (!catalog.types.includes(type) || !Number.isInteger(count) || count < 1 || count > 32)
    throw Error('Invalid building type or floor count')
  const roof = {
    residential: 'pitched',
    office: 'terrace',
    school: 'gabled',
    hospital: 'flat',
    industrial: 'flat',
  }[type]
  return {
    version: 1,
    type,
    name: type[0].toUpperCase() + type.slice(1),
    roof,
    basement: true,
    equipment: ['solar', 'heatPump', 'ventilation', 'tanks'],
    floors: Array.from({ length: count }, (_, i) => ({
      id: 'f' + i,
      name: i ? 'Floor ' + i : 'Ground',
      rooms: programs[type].map((kind, j) => ({ id: 'r' + i + '-' + j, kind })),
    })),
  }
}
export function normalize(input) {
  const b = structuredClone(input)
  const check = (test, msg) => {
    if (!test) throw Error(msg)
  }
  check(b?.version === 1 && catalog.types.includes(b.type), 'Unknown building or version')
  check(
    catalog.roofs.includes(b.roof) && typeof b.basement === 'boolean',
    'Invalid roof or basement',
  )
  check(
    Array.isArray(b.equipment) &&
      new Set(b.equipment).size === b.equipment.length &&
      b.equipment.every((k) => catalog.equipment.includes(k)),
    'Invalid equipment',
  )
  check(
    Array.isArray(b.floors) && b.floors.length >= 1 && b.floors.length <= 32,
    'Expected 1–32 floors',
  )
  check(b.basement || !b.equipment.includes('tanks'), 'Tanks require a basement')
  const ids = new Set()
  const id = (k) => {
    check(
      typeof k === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,62}$/.test(k) && !ids.has(k),
      'Invalid or duplicate ID',
    )
    ids.add(k)
  }
  const label = (k) =>
    check(
      typeof k === 'string' &&
        k.trim() &&
        k.length <= 80 &&
        !/[\x00-\x1f\p{Cs}\ufffe\uffff]/u.test(k),
      'Invalid label',
    )
  label(b.name)
  for (const f of b.floors) {
    id(f.id)
    label(f.name)
    check(
      Array.isArray(f.rooms) && f.rooms.length > 0 && f.rooms.length <= 12,
      'Expected 1–12 rooms',
    )
    for (const r of f.rooms) {
      id(r.id)
      check(catalog.rooms.includes(r.kind), 'Invalid room')
      r.name ??= r.kind
      label(r.name)
      r.custom = r.items !== undefined
      r.items ??= [...defaults[r.kind]]
      check(
        Array.isArray(r.items) &&
          r.items.length <= 6 &&
          r.items.every((k) => catalog.furniture.includes(k)),
        'Invalid furniture',
      )
    }
  }
  return b
}
