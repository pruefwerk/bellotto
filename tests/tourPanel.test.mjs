import test from 'node:test'
import assert from 'node:assert/strict'
import { rect2, contains } from '../src/engine/polygon.js'
import { floorPlan, updateHeading } from '../src/tour/tourPanel.js'
import { compileTour, transform } from '../src/tour/tourPlan.js'
import { residence } from '../examples/spatial.mjs'

test('Plan uses stable, scoped IDs for rooms, item selection, and a camera heading without rebuilding', () => {
  const model = residence()
  model.buildings[0].rotation = 90
  const plan = compileTour(model)
  const scope = plan.scopes[2]
  const pose = { eye: transform(scope, [3, 2, 1.5]), target: transform(scope, [4, 2, 1.5]) }
  const current = plan.stops.find((s) => s.scope === scope.id && s.kind === 'room')
  const level = plan.document.interiors[scope.apartment].levels[0]
  const item = scope.prefix + level.spaces.find((s) => s.items.length).items[0].id
  const full = floorPlan(plan, scope, pose, current.id, false, item)
  assert.ok(full.includes('data-room="' + current.id + '" fill="#bcdbc6"'))
  assert.ok(
    full
      .split('data-item="' + item + '"')[1]
      .split('>')[0]
      .includes('fill="#e99a5c"'),
  )
  assert.ok(!full.includes(plan.scopes[1].prefix))
  assert.equal(full.match(/<text /g).length, level.spaces.length)
  const mini = floorPlan(plan, scope, pose, current.id, true, item)
  assert.doesNotMatch(mini, /<text /)
  function checkHeading(text, expected) {
    const [, x, y, angle] = text.match(/translate\((\S+) (\S+)\) rotate\((\S+)\)/)
    assert.ok(Math.hypot(+x - 3, +y - 2, +angle - expected) < 1e-8)
  }
  checkHeading(mini, 0)
  const writes = []
  const map = {
    querySelector(selector) {
      assert.equal(selector, '[data-heading]')
      return { setAttribute: (...args) => writes.push(args) }
    },
  }
  updateHeading(map, scope, { ...pose, target: transform(scope, [3, 3, 1.5]) }, true)
  assert.equal(writes.length, 1)
  assert.equal(writes[0][0], 'transform')
  checkHeading(writes[0][1], 90)
})

test('Labels stay in the room around voids and escape supplied text', () => {
  const room = { id: 'a', polygon: rect2(0, 0, 10, 10), holes: [rect2(3, 3, 4, 4)], items: [] }
  const plan = {
    document: { levels: [{ spaces: [room], openings: [] }] },
    stops: [{ scope: 'level', id: 'a', name: 'A & <B>' }],
  }
  const svg = floorPlan(
    plan,
    { id: 'level', index: 0, prefix: '', name: 'Unit' },
    null,
    null,
    false,
  )
  const [, x, y] = svg.match(/<text x="([\d.]+)" y="([\d.]+)"/)
  assert.ok(!contains(room.holes[0], [Number(x), Number(y)]))
  assert.ok(contains(room.polygon, [Number(x), Number(y)]))
  assert.match(svg, /A &amp; &lt;B&gt;/)
  assert.match(svg, /fill-rule="evenodd"/)
})

test('Site plan projects the actual rotated plate, core and selected feature', () => {
  const wing = {
    x: 1,
    y: 0,
    width: 6,
    depth: 5,
    model: {
      floors: [
        {
          plate: [
            [0, 0],
            [6, 0],
            [6, 2],
            [4, 2],
            [4, 5],
            [0, 5],
          ],
        },
      ],
    },
    cores: [{ kind: 'lift', from: 0, to: 1, x: 1, y: 1, width: 1, depth: 1 }],
  }
  const plan = {
    document: {
      buildings: [{ id: 'home', name: 'Corner', rotation: 90, x: 10, y: 15, wings: [wing] }],
      features: [{ kind: 'tree', id: 'olive', x: 10, y: 12, width: 3, depth: 3 }],
    },
  }
  const svg = floorPlan(
    plan,
    { exterior: true, bounds: [0, 0, 0, 20, 30, 4] },
    null,
    null,
    false,
    'olive',
  )
  assert.match(svg, /data-room="building\/home"/)
  assert.match(svg, /M10 16L10 22L8 22L8 20L5 20L5 16Z/)
  assert.match(svg, /M9 17L9 18L8 18L8 17Z/)
  assert.match(svg, /data-item="olive" fill="#dc9465"/)
})

test('A closed opening remains visible on the plan', () => {
  const level = {
    spaces: [
      { id: 'a', polygon: rect2(0, 0, 2, 2), items: [] },
      { id: 'b', polygon: rect2(2, 0, 2, 2), items: [] },
    ],
    openings: [
      { id: 'portal', a: 'a', b: 'b', kind: 'door', locked: true, start: [2, 0.5], end: [2, 1.5] },
    ],
  }
  const svg = floorPlan(
    { document: { levels: [level] }, stops: [] },
    { id: 'level', index: 0, prefix: '', name: 'Unit' },
    null,
    null,
    false,
  )
  assert.match(svg, /data-item="portal"[^>]+stroke="#835331"/)
})
