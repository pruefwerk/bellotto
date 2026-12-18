import { catalog, roofs } from '../src/index.js'
import { kinds } from '../src/annotations/overlays.js'
import { writeFileSync } from 'node:fs'
const arr = (items, minItems = 0, maxItems) => ({ type: 'array', items, minItems, maxItems })
const obj = (properties, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
})
const num = { type: 'number', minimum: -100000, maximum: 100000 }
const str = { type: 'string', minLength: 1, maxLength: 100, pattern: '\\S' }
const id = { type: 'string', pattern: '^[a-zA-Z][a-zA-Z0-9_-]{0,62}$' }
const bool = { type: 'boolean' },
  unit = { type: 'number', minimum: 0, maximum: 1 }
const room = obj(
  {
    id,
    name: str,
    kind: { enum: catalog.rooms },
    items: arr({ enum: catalog.furniture }, 0, 6),
    apartment: id,
  },
  ['id', 'kind'],
)
const model = obj({
  version: { const: 1 },
  type: { enum: catalog.types },
  name: str,
  roof: { enum: catalog.roofs },
  basement: bool,
  equipment: { ...arr({ enum: catalog.equipment }), uniqueItems: true },
  floors: arr(obj({ id, name: str, rooms: arr(room, 1, 12) }), 1, 32),
})
const span = { ...num, minimum: 4 }
const wing = obj({
  id,
  x: num,
  y: num,
  z: num,
  width: span,
  depth: span,
  roof: { enum: roofs },
  pitch: { type: 'number', minimum: 5, maximum: 65 },
  model,
})
const feature = obj({
  id,
  kind: { enum: ['road', 'parking', 'path', 'lawn', 'tree', 'water'] },
  x: num,
  y: num,
  width: { ...num, exclusiveMinimum: 0 },
  depth: { ...num, exclusiveMinimum: 0 },
})
const element = { type: 'string', minLength: 1 }
const anchor = {
  oneOf: [
    obj({ element, mode: { const: 'semantic' } }, ['element']),
    obj({ element, mode: { const: 'named' }, name: str }),
    obj({ element, mode: { const: 'relative' }, x: unit, y: unit, z: unit }),
    obj({ element, mode: { const: 'local' }, x: num, y: num, z: num }),
    obj({ element, mode: { const: 'surface' }, u: unit, v: unit, offset: num }, [
      'element',
      'mode',
      'u',
      'v',
    ]),
  ],
}
const overlay = obj(
  {
    type: { enum: kinds },
    element,
    attachment: id,
    from: id,
    to: id,
    via: arr(id, 2),
    fill: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
    text: str,
    category: str,
    priority: num,
    value: unit,
    hidden: bool,
    dashed: bool,
    path: str,
  },
  ['type'],
)
const site = obj({
  version: { const: 2 },
  name: str,
  id,
  buildings: arr(obj({ id, name: str, x: num, y: num, rotation: num, wings: arr(wing, 1) }), 1),
  features: arr(feature),
  attachments: arr(obj({ id, object: str, anchor })),
  overlays: arr(overlay),
})
import { fixtures, rooms, rails, balconies } from '../src/engine/apartment.js'
const point = arr(num, 2, 2),
  polygon = arr(point, 3, 512)
const curve = obj({ points: arr(point, 2, 513), bulges: arr(num, 2, 512) }, ['points'])
const contour = { profile: curve, tolerance: positiveSpan() }
const aperture = {
  ...obj({ id, polygon, ...contour }, ['id']),
  anyOf: [{ required: ['polygon'] }, { required: ['profile'] }],
}
Object.assign(wing.properties, contour)
anchor.oneOf.push(
  obj(
    {
      element,
      mode: { const: 'wall' },
      loop: { type: 'integer', minimum: 0 },
      edge: { type: 'integer', minimum: 0 },
      u: unit,
      v: unit,
      offset: num,
    },
    ['element', 'mode', 'edge', 'u', 'v'],
  ),
)
Object.assign(model.properties.floors.items.properties, {
  height: { type: 'number', minimum: 1, maximum: 50 },
  heightSource: { const: 'interior' },
  plate: polygon,
  voids: arr(aperture, 0, 32),
})
wing.properties.facade = bool
wing.properties.cores = arr(
  obj({
    id,
    kind: { enum: ['lift', 'stair', 'shaft'] },
    x: num,
    y: num,
    width: positiveSpan(),
    depth: positiveSpan(),
    from: { type: 'integer' },
    to: { type: 'integer' },
  }),
  0,
  64,
)
function positiveSpan() {
  return { ...num, exclusiveMinimum: 0 }
}
wing.properties.basements = arr({ type: 'number', minimum: 1.8, maximum: 20 }, 1, 16)
wing.properties.mounts = arr(
  obj(
    {
      id,
      kind: { enum: ['solar', 'ventilation', 'heatPump', 'skylight', 'hatch', 'chimney', 'deck'] },
      x: num,
      y: num,
      width: { ...num, exclusiveMinimum: 0 },
      depth: { ...num, exclusiveMinimum: 0 },
      rotation: num,
    },
    ['id', 'kind', 'x', 'y', 'width', 'depth'],
  ),
  0,
  128,
)
site.properties.placements = {
  type: 'object',
  additionalProperties: obj({ x: num, y: num, rotation: num }, ['x', 'y']),
}
wing.properties.footprint = polygon
wing.properties.roofAxis = { enum: ['x', 'y'] }
const positive = { ...num, exclusiveMinimum: 0 }
const fixture = obj({
  id,
  kind: { enum: Object.keys(fixtures) },
  x: num,
  y: num,
  z: { ...num, minimum: 0 },
  rotation: num,
  width: positive,
  depth: positive,
  height: positive,
})
const space = obj(
  {
    id,
    name: str,
    kind: { enum: Object.keys(rooms) },
    variant: { enum: balconies },
    rail: { enum: rails },
    polygon,
    ...contour,
    holes: arr({ anyOf: [curve, polygon] }, 0, 64),
    items: arr(fixture),
    omitted: arr(str),
  },
  ['id', 'kind', 'polygon'],
)
const opening = obj(
  {
    id,
    kind: {
      enum: ['door', 'sliding', 'entrance', 'balconyDoor', 'window', 'arch', 'skylight', 'divider'],
    },
    start: point,
    end: point,
    a: id,
    b: { anyOf: [id, { type: 'null' }] },
    hinge: { enum: ['left', 'right'] },
    swing: { enum: ['in', 'out'] },
  },
  ['id', 'kind', 'start', 'end', 'a', 'b'],
)
const level = obj({
  id,
  name: str,
  z: num,
  height: positive,
  spaces: arr(space, 1),
  openings: arr(opening),
})
const interior = obj({
  version: { const: 3 },
  name: str,
  id,
  source: { enum: ['generated', 'supplied', 'inferred', 'measured'] },
  levels: arr(level, 1, 32),
  links: arr(obj({ a: id, b: id })),
  attachments: arr(obj({ id, object: str, anchor })),
  overlays: arr(overlay),
})
site.properties.interiors = { type: 'object', additionalProperties: { $ref: '#/$defs/interior' } }
const paint = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }
const part = {
  type: 'array',
  prefixItems: [unit, unit, unit, unit, unit, unit, paint],
  minItems: 7,
  maxItems: 7,
}
fixture.properties.parts = arr(part, 1, 96)
interior.properties.identity = { type: 'string', minLength: 1, maxLength: 512 }
site.properties.passages = arr(obj({ from: element, to: element }), 0, 4096)
wing.properties.cores.items.properties.flight = { enum: ['return', 'straight'] }
wing.properties.basementVoids = arr(arr(aperture, 0, 32), 0, 16)
wing.properties.facadeOpenings = arr(
  obj(
    {
      id,
      floor: id,
      kind: { enum: ['door', 'window', 'entrance'] },
      edge: { type: 'integer', minimum: 0 },
      offset: { ...num, minimum: 0 },
      sill: { ...num, minimum: 0 },
      width: positive,
      height: positive,
      color: paint,
    },
    ['id', 'floor', 'kind', 'edge', 'offset', 'sill', 'width', 'height'],
  ),
  0,
  512,
)
wing.properties.roofCuts = arr(obj({ id, polygon: arr(point, 3, 64), depth: positive }), 0, 16)
for (const field of ['clearance', 'height'])
  wing.properties.mounts.items.properties[field] = { type: 'number', minimum: 0, maximum: 50 }
writeFileSync(
  'schema.json',
  JSON.stringify(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: 'Bellotto architectural document',
      $defs: { interior },
      oneOf: [model, site, { $ref: '#/$defs/interior' }],
    },
    null,
    2,
  ),
)
