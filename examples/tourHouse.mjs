import { apartment, block, fixture, site } from '../src/index.js'

// A small courtyard garden on the sunny side, with a low reflecting pool.
function garden() {
  const features = []
  const add = (id, kind, x, y, width, depth) => features.push({ id, kind, x, y, width, depth })
  add('garden', 'lawn', -5, -4, 24, 22)
  add('terrace', 'path', 0.25, 10, 13.5, 2.1)
  add('pool', 'water', 2.1, 13.3, 6.3, 3)
  add('poolN', 'path', 1.8, 13, 6.9, 0.3)
  add('poolS', 'path', 1.8, 16.3, 6.9, 0.3)
  add('poolW', 'path', 1.8, 13.3, 0.3, 3)
  add('poolE', 'path', 8.4, 13.3, 0.3, 3)
  for (let i = 0; i < 6; i++) add('step' + i, 'path', 9.35, 12.25 + i * 0.82, 1.9, 0.68)
  for (let i = 0; i < 5; i++) add('cross' + i, 'path', 11.4 + i * 0.83, 14.7, 0.67, 1.05)
  for (let i = 0; i < 5; i++) add('entry' + i, 'path', -4.95 + i, 4.32, 0.93, 1.36)
  const trees = [
    [-3.4, -2.25, 2.8],
    [0.45, -2.5, 1.85],
    [5.3, -2.35, 2.5],
    [10.45, -2.44, 2.8],
    [14.1, -2.75, 2.4],
    [17, 0.3, 2.95],
    [16.1, 3.8, 1.75],
    [17.25, 6.25, 2.7],
    [16.35, 10.8, 1.9],
    [-2.8, 1.1, 2],
    [-3.5, 9.25, 2.65],
    [-1.95, 12.45, 2.8],
  ]
  trees.forEach(([x, y, d], i) => add('juniper' + i, 'tree', x - d / 2, y - d / 2, d, d))
  // Smaller evergreens define the pool court and frame the side paths.
  function border(x, y, dx, dy, n) {
    for (let i = 0; i < n; i++) {
      const d = 0.46 + 0.22 * Math.sin(71 * i + 23 * x) ** 2
      add('border' + features.length, 'tree', x + dx * i - d / 2, y + dy * i - d / 2, d, d)
    }
  }
  border(1.02, 13.18, 0, 0.66, 6)
  border(-0.86, 5.98, 0, 0.72, 6)
  border(14.98, 5.03, 0, 0.74, 8)
  border(11.98, 13.94, 0.72, 0, 6)
  border(1.82, 17.2, 0.72, 0, 10)
  return features
}

const plant = (id, x, y, h = 1.25, z = 0) =>
  fixture('plant', id, x, y, { width: h * 0.47, depth: h * 0.47, height: h, z })
const lamp = (id, x, y) =>
  fixture('light', id, x, y, { height: 0.83, width: 0.5, depth: 0.5, z: 2.27 })
const rug = (id, x, y, width, depth) => fixture('rug', id, x, y, { width, depth })
// Original geometric prints. Parts use normalized fixture coordinates, so the
// same art appears in an exported SVG, a geometry preview and the tour.
function print(id, x, y, rotation, width = 1.48) {
  let seed = 0
  for (const char of id) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0
  const colors = [
    ['#efcd9b', '#a65335', '#995c35', '#324747', '#f9aa53'],
    ['#eacda3', '#3b786b', '#974d34', '#bf7947', '#ed924e'],
    ['#c5c6b5', '#6b9688', '#224a56', '#f8d08a', '#db7142'],
  ][seed % 3]
  // Four compositions of overlapping ink blocks. Depth separates the layers.
  const blocks = [
    [
      [0.09, 0.13, 0.82, 0.39],
      [0.09, 0.13, 0.82, 0.19],
      [0.24, 0.23, 0.22, 0.52],
      [0.71, 0.56, 0.14, 0.21],
    ],
    [
      [0.12, 0.17, 0.22, 0.65],
      [0.42, 0.25, 0.46, 0.54],
      [0.31, 0.37, 0.31, 0.16],
      [0.73, 0.13, 0.12, 0.19],
    ],
    [
      [0.09, 0.13, 0.39, 0.74],
      [0.26, 0.13, 0.65, 0.26],
      [0.32, 0.19, 0.08, 0.54],
      [0.54, 0.48, 0.21, 0.31],
    ],
    [
      [0.09, 0.13, 0.54, 0.47],
      [0.43, 0.13, 0.48, 0.22],
      [0.72, 0.13, 0.19, 0.35],
      [0.31, 0.44, 0.17, 0.26],
    ],
  ][seed % 4]
  return fixture('picture', id, x, y, {
    z: 1.19,
    height: 0.98,
    width,
    rotation,
    parts: [
      [0, 0, 0, 1, 0.65, 1, '#774826'],
      [0.024, 0.65, 0.035, 0.952, 0.12, 0.93, '#fff0d6'],
      [0.09, 0.77, 0.13, 0.82, 0.04, 0.74, colors[0]],
      ...blocks.map(([left, bottom, w, h], i) => [
        seed & 4 ? left : 1 - left - w,
        0.81 + i * 0.04,
        bottom,
        w,
        0.04,
        h,
        colors[i + 1],
      ]),
    ],
  })
}

function gardenRooms() {
  const living = [
    fixture('sofa', 'settee', 1.93, 6.43, { width: 2.58, height: 0.9, depth: 1.01 }),
    print('ochre', 1.93, 5.8525, 0, 1.84),
    plant('fern', 0.35, 6.45, 0.96),
    rug('loom', 2.05, 8.16, 2.96, 2.12),
    fixture('coffeeTable', 'lowTable', 2.13, 8.06, { z: 0.02, width: 1.17, depth: 0.68 }),
    plant('tablePlant', 2.4, 8.06, 0.34, 0.45),
    fixture('armchair', 'reading', 0.81, 8.87, { rotation: -120, z: 0.02 }),
    plant('fig', 4.38, 9.43, 1.89),
    lamp('pendant', 2.16, 8.05),
  ]
  const dining = [
    fixture('table', 'oakTable', 7, 7.89, { width: 1, depth: 1.87, height: 0.78 }),
    lamp('linen', 7, 7.89),
    plant('herbs', 7, 7.89, 0.44, 0.78),
    plant('olive', 5.49, 9.46, 1.53),
  ]
  for (const x of [6.12, 7.88])
    for (const y of [7.46, 8.32])
      dining.push(fixture('chair', 'chair' + dining.length, x, y, { rotation: x < 7 ? -90 : 90 }))
  const kitchen = [
    fixture('island', 'island', 11.44, 7.69, { width: 1.92 }),
    fixture('stool', 'stoolA', 11.04, 6.99),
    fixture('stool', 'stoolB', 11.83, 6.99),
    lamp('brass', 11.44, 7.69),
    fixture('hood', 'extractor', 13.65, 7.52, { z: 1.55, height: 0.9, rotation: 90 }),
    plant('rosemary', 12.03, 7.62, 0.39, 0.93),
    plant('sage', 9.55, 9.47, 1.2),
  ]
  for (const [i, kind] of ['cabinet', 'sink', 'counter', 'dishwasher', 'cabinet'].entries())
    kitchen.push(fixture(kind, 'wall' + i, 10.18 + 0.62 * i, 9.56, { rotation: 180 }))
  for (const [i, kind] of ['fridge', 'oven', 'hob', 'counter', 'cabinet'].entries())
    kitchen.push(fixture(kind, 'pantry' + i, 13.54, 6.25 + 0.635 * i, { rotation: 90 }))
  return [living, dining, kitchen]
}

function bedrooms() {
  function bedroom(id, x, guest = false) {
    return [
      fixture(guest ? 'singleBed' : 'bed', id + 'Bed', x + 1.23, 1.23, { rotation: -90 }),
      fixture('sideTable', id + 'Side', x + 0.44, 2.38),
      fixture(guest ? 'dresser' : 'wardrobe', id + 'Cabinet', x + 3.46, 1.87, { rotation: 90 }),
      plant(id + 'Palm', x + 0.56, 3.57, 1.5),
      print(id + 'Print', x + (guest ? 0.0775 : 0.105), 1.23, -90),
      rug(id + 'Weave', x + 1.92, 2.67, 1.92, 0.8),
      lamp(id + 'Light', x + 2.36, 2.14),
    ]
  }
  return [
    bedroom('west', 0),
    bedroom('east', 4, true),
    [
      fixture('desk', 'desk', 9.5, 0.57, { width: 1.72 }),
      fixture('chair', 'deskChair', 9.5, 1.32, { rotation: 180 }),
      fixture('shelf', 'books', 8.36, 2.01, { rotation: -90 }),
      fixture('armchair', 'club', 10.26, 3.45, { rotation: 139 }),
      plant('palm', 10.62, 0.56, 0.95),
      lamp('studyLight', 9.5, 1.62),
    ],
    [
      fixture('bath', 'tub', 12, 0.59),
      fixture('shower', 'shower', 13.37, 0.64, { rotation: 90 }),
      fixture('basin', 'vanity', 11.43, 2.23, { rotation: -90 }),
      fixture('mirror', 'vanityGlass', 11.12, 2.23, { rotation: -90, z: 1.1 }),
      fixture('toilet', 'toilet', 13.45, 3.48, { rotation: 90 }),
      plant('bathFern', 13.47, 1.68, 0.92),
    ],
  ]
}

export function tourHouse() {
  const house = block('juniper', 'rectangle', {
    name: 'Juniper House',
    floors: 1,
    roof: 'pitched',
    pitch: 23,
  })
  const wing = house.wings[0]
  Object.assign(wing, { width: 14, depth: 10 })
  wing.model.basement = false
  wing.model.equipment = []
  const floor = wing.model.floors[0]
  floor.rooms = [{ id: 'home', kind: 'empty', apartment: 'a' }]
  const address = [house.id, wing.id, 'floor', floor.id, 'apartment', 'a'].join('/')
  const unit = apartment('family', { name: 'Garden floor', height: 3.1, balcony: false })
  unit.source = 'supplied'
  const level = unit.levels[0]
  const hall = level.spaces[0]
  hall.name = 'Gallery'
  hall.items = [
    rug('runner', 7, 5, 11.8, 0.74),
    print('galleryA', 1.25, 4.3025, 0),
    print('galleryB', 5.56, 5.6975, 180, 1.34),
    print('galleryC', 8.49, 5.6975, 180, 1.38),
    print('galleryD', 12.15, 5.6975, 180),
    lamp('globeWest', 2.5, 5),
    lamp('globeMid', 7, 5),
    lamp('globeEast', 11.5, 5),
  ]
  level.spaces = [hall]
  level.openings = [level.openings[0]]
  const north = hall.polygon[0][1],
    south = hall.polygon[2][1]
  function bay(id, name, kind, left, right, items, door, win) {
    const rear = id.startsWith('n'),
      y = rear ? 0 : south,
      end = rear ? north : 10
    const a = 'l0-' + id
    level.spaces.push({
      id: a,
      name,
      kind,
      items,
      polygon: [
        [left, y],
        [right, y],
        [right, end],
        [left, end],
      ],
    })
    for (const [type, span, at, b] of [
      ['door', door, rear ? north : south, hall.id],
      ['window', win, rear ? 0 : 10, null],
    ]) {
      level.openings.push({
        id: id + type,
        kind: type,
        a,
        b,
        start: [span[0], at],
        end: [span[1], at],
      })
    }
  }
  const [living, dining, kitchen] = gardenRooms()
  bay('s0', 'Living room', 'living', 0, 5, living, [3.55, 4.72], [0.64, 4])
  bay('s1', 'Dining room', 'dining', 5, 9, dining, [6.4, 7.6], [5.74, 7.49])
  level.openings.push({
    id: 'patioDoor',
    kind: 'entrance',
    a: 'l0-s1',
    b: null,
    start: [7.69, 10],
    end: [8.8, 10],
  })
  bay('s2', 'Kitchen', 'kitchen', 9, 14, kitchen, [9.36, 10.5], [10.05, 12.97])
  const [west, east, study, bath] = bedrooms()
  bay('n0', 'Main bedroom', 'bedroom', 0, 4, west, [2.46, 3.55], [1.13, 3.14])
  bay('n1', 'Guest bedroom', 'guest', 4, 8, east, [6.46, 7.55], [5.13, 7.14])
  bay('n2', 'Study', 'study', 8, 11, study, [8.54, 9.58], [8.49, 10.28])
  bay('n3', 'Bathroom', 'bathroom', 11, 14, bath, [11.64, 12.67], [11.54, 12.5])
  for (const [i, x] of [5, 9].entries())
    level.openings.push({
      id: 'arch' + i,
      kind: 'arch',
      a: 'l0-s' + i,
      b: 'l0-s' + (i + 1),
      start: [x, 6.48],
      end: [x, 8.84],
    })
  level.openings.push({
    id: 'eastWindow',
    kind: 'window',
    a: hall.id,
    b: null,
    start: [14, 4.5],
    end: [14, 5.5],
  })
  const model = site([house], house.name)
  model.interiors = { [address]: unit }
  model.placements = { [address]: { x: 0, y: 0, rotation: 0 } }
  model.features = garden()
  for (const [id, object, local] of [
    ['lounge', 'Living room', 'l0-s0'],
    ['table', 'Dining table', 'oakTable'],
    ['kitchen', 'Kitchen', 'l0-s2'],
  ]) {
    model.attachments.push({
      id,
      object,
      anchor: { element: address + '/unit/' + local, mode: 'named', name: 'center' },
    })
  }
  return model
}
