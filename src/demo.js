import { block, site } from './engine/geometry.js'
export function demo() {
  const doc = site([
    block('west', 'L', { name: 'West court', x: 3, y: 3, roof: 'pitched' }),
    block('north', 'rectangle', {
      name: 'Garden offices',
      x: 41,
      y: 4,
      type: 'office',
      floors: 4,
      roof: 'terrace',
    }),
    block('studio', 'hall', { name: 'Studios', x: 5, y: 42, type: 'industrial', roof: 'sawtooth' }),
    block('east', 'row', {
      name: 'Terrace houses',
      x: 73,
      y: 24,
      rotation: 90,
      roof: 'gabled',
      type: 'residential',
    }),
  ])
  doc.features = [
    ['avenue', 'road', -2, 32, 58, 6],
    ['walk', 'path', 32, 0, 3, 70],
    ['park', 'lawn', 39, 21, 17, 10],
    ['pool', 'water', 43, 23, 10, 5],
    ['carpark', 'parking', 7, 65, 26, 6],
    ...[
      [4, 29],
      [12, 29],
      [20, 29],
      [28, 29],
      [39, 23],
      [40, 28],
      [55, 28],
      [54, 41],
      [54, 50],
      [55, 58],
      [71, 19],
      [38, 6],
      [38, 13],
      [25, 67],
    ].map(([x, y], i) => ['tree' + i, 'tree', x, y, 2, 2]),
  ].map(([id, kind, x, y, width, depth]) => ({ id, kind, x, y, width, depth }))
  doc.attachments = [
    { id: 'a', object: 'Gallery', anchor: { element: 'west/w0/floor/f1/room/r1-1' } },
    {
      id: 'b',
      object: 'Terrace',
      anchor: { element: 'north/w0/roof', mode: 'surface', u: 0.8, v: 0.7 },
    },
    { id: 'c', object: 'Workshop', anchor: { element: 'studio/w0/floor/f0/stairs' } },
    { id: 'd', object: 'Courtyard', anchor: { element: 'park' } },
  ]
  doc.overlays = [
    { type: 'connection', from: 'a', to: 'b', dashed: true },
    { type: 'badge', attachment: 'a', text: '01' },
    { type: 'callout', attachment: 'b', text: 'Terrace' },
    { type: 'icon', attachment: 'c', path: 'M4 20V4L20 12L4 12', fill: '#b84732' },
    { type: 'badge', attachment: 'd', text: '02', fill: '#0e8069' },
  ]
  return doc
}
