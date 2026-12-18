import test from 'node:test'
import assert from 'node:assert/strict'
import { area, ring, intersectionArea, contains, spin } from '../src/engine/polygon.js'
import { importPlan, unitScene, fixture, apartment } from '../src/index.js'
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`)
test('closed path and nested transforms import into local metres', () => {
  const doc = importPlan(
    '<svg><g transform="translate(10 5)"><g transform="rotate(90)"><path id="k" data-kind="kitchen" d="M0 0 H4 V2 H0 Z"/></g><rect id="b" x="8" y="0" width="2" height="3" transform="scale(2)"/></g></svg>',
    0.5,
  )
  const [k, b] = doc.levels[0].spaces
  near(area(k.polygon), 2)
  near(area(b.polygon), 6)
  assert.ok(contains(k.polygon, [4.5, 3.5]))
  assert.equal(k.kind, 'kitchen')
  const rel = importPlan('<svg><path d="m0 0 3 0 v2 h-3 z"/></svg>')
  near(area(rel.levels[0].spaces[0].polygon), 6)
  for (const source of [
    '<svg><path d="M0 0 C1 2 3 4 5 6 Z"/></svg>',
    '<svg><path d="M0 0 L1 0 L1 1"/></svg>',
    '<svg><path d="M0 0 H3 V2 Z M4 0 H5 V1 Z"/></svg>',
    '<svg><g transform="scale(0)"><rect width="4" height="2"/></g></svg>',
    '<svg><use href="file.svg#p"/></svg>',
    '<svg><rect width="1" height="2" onclick="alert(1)"/></svg>',
    '<svg><g><rect width="1" height="2"/></svg>',
  ])
    assert.throws(() => importPlan(source))
})
test('area is translation invariant and self-intersection rejects small crossings', () => {
  const p = [
    [999999, 999999],
    [999999.001, 999999],
    [999999.001, 999999.001],
    [999999, 999999.001],
  ]
  near(area(ring(p)), 1e-6)
  near(intersectionArea(p, p), 1e-6)
  assert.throws(
    () =>
      ring([
        [0, 0],
        [0.1, 0],
        [0.05, 0],
        [0.1, 0.1],
        [0, 0.1],
      ]),
    /Backtracking|Self-intersecting/,
  )
  assert.throws(() =>
    ring([
      [0, 0],
      [0.02, 0.02],
      [0, 0.03],
      [0.03, 0],
      [0.03, 0.04],
    ]),
  )
})
test('named fixture anchors follow rotation; named concave room anchors remain within polygon', () => {
  const d = importPlan('<svg><polygon id="r" points="0,0 6,0 6,2 2,2 2,6 0,6"/></svg>')
  d.levels[0].spaces[0].items = [
    fixture('wardrobe', 'w', 1, 3, { width: 0.8, depth: 0.5, rotation: 90 }),
  ]
  const s = unitScene(d),
    [x, y] = s.resolve({ element: 'w', mode: 'named', name: 'north-wall' }).position
  near(x, 1.25)
  near(y, 3)
  for (const name of [
    'center',
    'ceiling-center',
    'north-wall',
    'east-wall',
    'south-wall',
    'west-wall',
  ])
    assert.ok(
      contains(
        d.levels[0].spaces[0].polygon,
        s.resolve({ element: 'r', mode: 'named', name }).position,
      ),
    )
})
test('opening surface anchors use the opening segment and vertical extent', () => {
  const d = apartment(),
    o = d.levels[0].openings.find((o) => o.kind === 'window'),
    s = unitScene(d)
  const q = s.resolve({ element: o.id, mode: 'surface', u: 0.25, v: 0.5 }).position
  near(q[0], o.start[0] + (o.end[0] - o.start[0]) * 0.25)
  near(q[1], o.start[1] + (o.end[1] - o.start[1]) * 0.25)
  near(q[2], 1.51)
})
test('displaced label boxes are hit-testable and non-overlapping; every reference remains represented', () => {
  const d = apartment('studio')
  for (let i = 0; i < 250; i++) {
    const id = 'r' + i
    d.attachments.push({ id, object: 'Reference ' + i, anchor: { element: 'l0-hall' } })
    d.overlays.push({ type: 'callout', attachment: id })
  }
  const p = unitScene(d).project({ aggregate: 'individual', view: 'floor' }),
    boxes = p.clusters.filter((m) => m.box)
  assert.equal(p.clusters.length, 250)
  assert.ok(boxes.length > 1)
  for (const [i, m] of boxes.entries()) {
    const [a, b, c, e] = m.box
    assert.ok(a >= 0 && b >= 0 && c <= p.w && e <= p.h)
    for (const n of boxes.slice(i + 1)) {
      const [f, g, h, j] = n.box
      assert.ok(c <= f || h <= a || e <= g || j <= b)
    }
    assert.deepEqual(p.hit((a + c) / 2, (b + e) / 2), { attachments: m.ids })
  }
  assert.ok(p.clusters.some((m) => m.labelOmitted))
})
