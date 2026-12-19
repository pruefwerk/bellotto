import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apartment, createScene, fixture } from '../src/index.js'
import { dist, mix, rect2, spin } from '../src/engine/polygon.js'
import { navigation } from '../src/tour/tourPaths.js'
import { roomStops } from '../src/tour/tourStops.js'
import { residence } from '../examples/spatial.mjs'
import { tourHouse } from '../examples/tourHouse.mjs'

const left = [1, 1.5, 1.5],
  right = [5, 1.5, 1.5]
function pair(width = 1, change = {}) {
  return {
    id: 'level',
    name: 'Level',
    height: 2.8,
    z: 0,
    spaces: [
      { id: 'A', kind: 'living', polygon: rect2(0, 0, 3, 3), items: [] },
      { id: 'B', kind: 'dining', polygon: rect2(3, 0, 3, 3), items: [] },
    ],
    openings: [
      {
        id: 'door',
        kind: 'door',
        a: 'A',
        b: 'B',
        start: [3, 1.5 - width / 2],
        end: [3, 1.5 + width / 2],
        ...change,
      },
    ],
  }
}
function check(nav, a, b) {
  const path = nav.route(a, b)
  assert(path)
  assert.deepEqual(path[0], a)
  assert.deepEqual(path.at(-1), b)
  for (let i = 1; i < path.length; i++) {
    const u = path[i - 1],
      v = path[i]
    const count = Math.ceil(dist(u, v) / 0.02)
    for (let j = 0; j <= count; j++) assert(nav.valid(mix(u, v, j / count)))
    assert(dist(nav.slide(u, [v[0] - u[0], v[1] - u[1]]), v) < 1e-6)
  }
  return path
}

test('Both homes keep original living framing and reach dining and kitchen around furniture', () => {
  for (const doc of [tourHouse(), residence()]) {
    const unit = createScene(Object.values(doc.interiors)[0])
    const level = unit.document().levels[0]
    const nav = navigation(level, { connected: (a, b) => !!unit.route(a, b) })
    const local = (p) => p
    const raw = roomStops(level, '', local)
    const stops = roomStops(level, '', local, { reachable: nav.reachable })
    const [living, dining, kitchen] = ['living', 'dining', 'kitchen'].map((kind) =>
      stops.find((s) => s.roomKind === kind),
    )
    assert.deepEqual(
      living,
      raw.find((s) => s.id === living.id),
    )
    const table = level.spaces.find((s) => s.id === dining.id).items.find((i) => i.kind === 'table')
    assert.deepEqual(dining.target.slice(0, 2), [table.x, table.y])
    assert(check(nav, living.eye, dining.eye).length > 2)
    assert(check(nav, dining.eye, kitchen.eye).length > 2)
    for (const s of stops) assert(nav.route(living.eye, s.eye), s.name)
  }
})

test('A topological route can be too narrow, blocked by furniture or too low to walk', () => {
  const cabinet = fixture('cabinet', 'cupboard', 2.74, 1.5, { width: 0.32, depth: 1.28 })
  for (const [width, items, options, reason] of [
    [0.46, [], {}, /narrow/],
    [1, [cabinet], {}, /blocked/],
    [1, [], { headroom: 2.09 }, /headroom/],
    [0.76, [], { bodyRadius: 0.4 }, /narrow/],
    [0.76, [], { near: 0.13 }, /narrow/],
  ]) {
    const l = pair(width)
    l.spaces[0].items = items
    const unit = createScene({
      ...apartment('studio'),
      levels: [l],
      links: [],
      attachments: [],
      overlays: [],
    })
    assert.deepEqual(unit.route('A', 'B'), ['A', 'B'])
    const nav = navigation(l, options)
    assert.equal(nav.route(left, right), null)
    assert.match(nav.portals[0].reason, reason)
    assert(nav.slide(left, [40, 0])[0] < 3)
  }
})

test('Opening spans are eroded by jambs and visitor radius and split around a partial obstruction', () => {
  const nav = navigation(pair())
  assert.deepEqual(check(nav, left, right), [left, right])
  const [[low, high]] = nav.portals[0].intervals
  assert(Math.abs(low - 0.245) < 1e-6 && Math.abs(high - 0.755) < 1e-6)
  const l = pair(2.4, { kind: 'arch' })
  l.spaces[1].items = [fixture('plant', 'vase', 3.31, 1.5, { width: 0.35, depth: 0.35 })]
  const around = navigation(l)
  assert.equal(around.portals[0].intervals.length, 2)
  assert(check(around, left, right).length > 2)
  assert(around.slide(left, [4, 0])[0] < 3)
})

test('Closed doors, glass, dividers and missing floor connections block even a long step', () => {
  for (const change of [
    { closed: true },
    { open: false },
    { locked: true },
    { kind: 'window' },
    { kind: 'skylight' },
    { kind: 'divider' },
    { kind: 'entrance', b: null },
  ]) {
    const nav = navigation(pair(1, change))
    assert(!nav.portals[0].clear)
    assert.equal(nav.route(left, right), null)
    const eye = nav.slide(left, [4, 0])
    assert(nav.valid(eye))
    assert.equal(nav.room(eye), 'A')
  }
  assert.equal(navigation(pair(), { connected: () => false }).route(left, right), null)
  const disconnected = pair()
  disconnected.openings = []
  assert.equal(navigation(disconnected).route(left, right), null)
})

test('An open balcony door leads to its actual floor, with the rail and elevation respected', () => {
  const l = pair(1, { kind: 'balconyDoor' })
  l.z = 3.2
  l.spaces[1].kind = 'balcony'
  const nav = navigation(l)
  const eye = [1, 1.5, 4.7]
  assert(!nav.valid(left))
  assert.equal(nav.route(eye, right), null)
  const moved = nav.slide(eye, [10, 0])
  assert(nav.valid(moved))
  assert.equal(nav.room(moved), 'B')
  assert(moved[0] < 5.8)
  assert.equal(moved[2], 4.7)
  assert(!navigation({ ...l, height: 1.78 }).valid(eye))
})

test('Sweeps detour around a floor opening, slide along oblique walls and stop at corners', () => {
  const l = pair()
  l.spaces = l.spaces.slice(0, 1)
  l.spaces[0].polygon = rect2(0, 0, 6, 3)
  l.spaces[0].holes = [rect2(2, 1, 2, 1)]
  l.openings = []
  const nav = navigation(l)
  assert.equal(nav.room([3, 1.5, 1.5]), null)
  assert(check(nav, left, right).length > 2)
  assert(nav.slide(left, [4, 0])[0] < 1.8)
  const rotate = (p) => [...spin(p, 37), 1.5]
  l.spaces[0].polygon = l.spaces[0].polygon.map((p) => spin(p, 37))
  l.spaces[0].holes = []
  const slope = navigation(l)
  const along = slope.slide(rotate(left), spin([-4, 1], 37))
  assert(slope.valid(along))
  assert(dist(along, rotate([0.3, 2.5])) < 1e-6)
  const corner = slope.slide(along, spin([-2, 5], 37))
  assert(slope.valid(corner))
  assert(dist(corner, rotate([0.3, 2.7])) < 1e-6)
})

test('A fast diagonal sweep detects a thin rotated fixture at a large offset', () => {
  const level = pair()
  const x = 180000,
    y = -270000,
    angle = 37
  const screen = fixture('cabinet', 'screen', x, y, { width: 3, depth: 0.04, rotation: angle })
  level.openings = []
  level.spaces = [
    { id: 'one', kind: 'living', polygon: rect2(x - 8, y - 8, 16, 16), items: [screen] },
  ]
  const nav = navigation(level)
  function eye(offset) {
    const [u, v] = spin([0, offset], angle)
    return [x + u, y + v, 1.5]
  }
  const impact = nav.slide(eye(-6), spin([0, 12], angle))
  assert(nav.valid(impact))
  assert(dist(impact, eye(-0.24)) < 1e-6)
  assert(check(nav, eye(-6), eye(6)).length > 2)
})
