import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  apartment,
  unitScene,
  importPlan,
  fixture,
  styles,
  templates,
  createUnitMeshModel,
} from '../src/index.js'
import { baseFragments } from '../src/engine/projection.js'
const digest = (svg) => createHash('sha256').update(svg).digest('hex')
const family = () => apartment('family', { balcony: 'corner', rail: 'glass' })
function equivalent(scene, opts) {
  const ref = unitScene(scene.document())
  assert.deepEqual(scene.summary(), ref.summary())
  assert.deepEqual(scene.elements(), ref.elements())
  const a = scene.project(opts),
    b = ref.project(opts)
  assert.equal(digest(a.svg), digest(b.svg), JSON.stringify(opts))
  assert.equal(digest(baseFragments(a.layers).join('')), digest(a.layers.base))
  assert.deepEqual(a.clusters, b.clusters)
  for (let row = 1; row < 8; row++)
    for (let col = 1; col < 9; col++) {
      const p = [(a.w * col) / 9, (a.h * row) / 8]
      assert.deepEqual(a.hit(...p), b.hit(...p))
    }
  return a
}
test('furniture validation preserves traversal, overlapping pairs, route warnings and immutable snapshots', () => {
  let doc = importPlan(
    '<svg><rect id="hall" width="7" height="6"/><rect id="office" x="7" width="5" height="6"/></svg>',
  )
  const [r, t] = doc.levels[0].spaces
  r.omitted = ['plant']
  r.items = ['one', 'two', 'three', 'four'].map((id, i) => fixture('plant', id, 1 + i * 0.02, 1))
  t.items = [fixture('plant', 'five', 8, 2), fixture('plant', 'six', 8.01, 2)]
  doc.attachments = [
    { id: 'p', object: 'paper', anchor: { element: 'one', mode: 'local', x: 0.1, y: 0, z: 0 } },
    { id: 'r', object: 'fixed', anchor: { element: 'office' } },
  ]
  doc.overlays = doc.attachments.map((a) => ({ type: 'marker', attachment: a.id }))
  const old = unitScene(doc),
    opts = { view: 'isometric', walls: 'full', rotation: 22, visibility: 'hide' }
  const original = old.render(opts)
  let next = old
  const added = fixture('plant', 'added', 1.06, 1)
  for (const cmd of [
    { action: 'move', id: 'two', x: 3 },
    { action: 'move', id: 'one', y: 1.04 },
    { action: 'place', id: r.id, item: added },
    { action: 'remove', id: 'three' },
    { action: 'move', id: 'added', z: 1.1 },
    { action: 'remove', id: 'four' },
    { action: 'move', id: 'five', x: 9 },
    { action: 'move', id: 'two', x: 1.03 },
  ]) {
    next = next.edit(cmd)
    if (cmd.item) added.x = -42
    equivalent(next, opts)
    const { validation: v } = next.workStats()
    assert.equal(v.scope, 'fixture')
    assert.equal(v.anchorsChecked, cmd.id === 'one' ? 1 : 0)
    assert.deepEqual(next.route('hall', 'office'), old.route('hall', 'office'))
    assert.deepEqual(next.inspectRemoval('hall'), unitScene(next.document()).inspectRemoval('hall'))
  }
  assert.equal(next.document().levels[0].spaces[0].items.at(-1).x, 1.06)
  assert.throws(() => next.edit({ action: 'move', id: 'one', width: 0.09 }), /Anchor outside/)
  assert.throws(() =>
    next.edit({ action: 'place', id: 'office', item: fixture('plant', 'p', 8, 2) }),
  )
  assert.throws(() => next.edit({ action: 'remove', id: 'one' }))
  assert.throws(() => next.edit({ action: 'move', id: 'two', x: -4 }))
  assert.equal(old.render(opts), original)
  const nextStructural = next.edit({ action: 'finish', id: 'hall', name: 'Entrance' })
  assert.equal(nextStructural.workStats().validation.scope, 'unit')
  equivalent(nextStructural, opts)
})
test('all styles support exact DOM partitions, local visibility, selection and blueprint scale', () => {
  const d = family(),
    id = 'l0-s0-i0',
    initial = unitScene(d)
  for (const style of styles) {
    const options = { view: 'isometric', walls: 'low', style, selected: id }
    initial.render(options)
    const moved = initial.edit({ action: 'move', id, x: 1.8 })
    equivalent(moved, options)
    const v = moved.workStats().visibility
    assert.ok(v.reusedFaces > v.builtFaces && v.reusedPaint > v.paintedFaces && v.reusedGroups > 0)
    assert.equal(v.builtFaces, 18)
    equivalent(moved, { view: 'floor', style, transparent: true, selected: id })
    const undo = moved.edit({ action: 'move', id, x: 1.75 })
    assert.equal(digest(undo.render(options)), digest(initial.render(options)))
  }
})
test('edit with no projected changes and repeated compound edits keep cold-equivalent painter ordering', () => {
  let u = unitScene(family())
  const opt = { view: 'cutaway', walls: 'auto', rotation: -33.7 }
  u.render(opt)
  const sequence = [
    { action: 'move', id: 'l0-s0-i0', x: 1.76 },
    { action: 'move', id: 'l0-s0-i0', x: 1.8 },
    { action: 'place', id: 'l0-hall', item: fixture('plant', 'new', 6, 5) },
    { action: 'move', id: 'new', x: 7, rotation: 32 },
    { action: 'remove', id: 'new' },
    { action: 'finish', id: 'l0-outside', rail: 'metal' },
    { action: 'move', id: 'l0-s0-i0', x: 1.76 },
    { action: 'move', id: 'l0-s0-i0', x: 1.76 },
  ]
  for (const cmd of sequence) {
    u = u.edit(cmd)
    equivalent(u, opt)
  }
  assert.equal(u.workStats().visibility.cachedLevels, 1)
  equivalent(u, { ...opt, rotation: 195 })
  assert.equal(u.workStats().visibility.reusedFaces, 0)
})
test('all 12 templates retain the correct geometry under consecutive moves and changing visibility', () => {
  for (const [n, key] of Object.keys(templates).entries()) {
    const d = apartment(key, { balcony: 'corner', rail: 'glass' }),
      i = d.levels[0].spaces.flatMap((r) => r.items ?? [])[0]
    const opts = {
      view: ['section', 'exploded', 'cutaway', 'isometric'][n % 4],
      rotation: n * 29.57 - 46,
      walls: ['full', 'low', 'off', 'auto'][n % 4],
      style: styles[n % styles.length],
    }
    let scene = unitScene(d)
    scene.render(opts)
    scene = scene.edit({ action: 'move', id: i.id, rotation: i.rotation + 180 })
    equivalent(scene, opts)
    const next = scene.edit({ action: 'move', id: i.id, rotation: i.rotation })
    equivalent(next, { ...opts, visibility: 'hide' })
    equivalent(next, { ...opts, furnished: false })
  }
})
test('camera, cache eviction and interleaved branches maintain independent projections', () => {
  const a = unitScene(apartment('maisonette', { balcony: 'corner', rail: 'glass' }))
  const views = [0, 25, -40, 95, 172].map((rotation) => ({
    view: 'exploded',
    rotation,
    walls: 'full',
  }))
  for (const o of views) a.project(o)
  const s = a.document().levels[1].spaces.flatMap((r) => r.items ?? [])[0]
  const b = a.edit({ action: 'move', id: s.id, rotation: s.rotation + 180 }),
    c = a.edit({ action: 'remove', id: s.id })
  for (const u of [b, c, a]) {
    equivalent(u, views[4])
    equivalent(u, views[0])
  }
  assert.equal(b.workStats().visibility.reusedFaces, 0)
})
test('a refused move keeps the warmed model and does not increment its revision', () => {
  const model = createUnitMeshModel(family()),
    mesh = model.mesh(),
    cmd = { action: 'move', id: 'l0-s0-i0', x: 1.8 }
  assert.throws(() => model.edit({ ...cmd, x: NaN }))
  assert.throws(() => model.edit({ ...cmd, height: 500 }))
  assert.equal(mesh, model.mesh())
  const edit = model.edit(cmd)
  assert.equal(edit.revision, 1)
  assert.equal(edit.validation.fixturePairs, 4)
  assert.equal(edit.validation.room, 'l0-s0')
  assert.equal(edit.retainedChunks, 113)
})

import { intersectionArea, rect2 } from '../src/engine/polygon.js'
test('clear plan labels fit inside the projected space and avoid furniture in rotated rooms', () => {
  for (const key of Object.keys(templates)) {
    const doc = apartment(key, { balcony: 'corner', rail: 'glass' })
    const model = unitScene(doc)
    for (const l of doc.levels)
      for (const rotation of [0, 27, 135]) {
        const p = model.project({
          view: 'floor',
          floor: l.id,
          rotation,
          transparent: !!rotation,
          labelPlacement: 'clear',
        })
        assert.equal(p.roomLabels.length, l.spaces.length)
        assert.ok(p.roomLabels.some((r) => r.box))
        for (const { id, box, size } of p.roomLabels) {
          if (!box) continue
          assert.ok([22, 18, 14].includes(size))
          const [x, y, x2, y2] = box
          const rect = rect2(x, y, x2 - x, y2 - y)
          assert.ok(
            Math.abs(intersectionArea(p.polygon(id), rect) - (x2 - x) * (y2 - y)) < 0.001,
            key + ' ' + id,
          )
          for (const f of l.spaces.find((s) => s.id === id).items ?? []) {
            assert.ok(intersectionArea(p.polygon(f.id), rect) < 0.001, f.id)
          }
        }
      }
  }
})
test('clear labels avoid a concave notch, expose omitted names and leave centered plans unchanged', () => {
  const d = importPlan('<svg><polygon id="corner" points="0,0 6,0 6,2 2,2 2,6 0,6"/></svg>')
  const room = d.levels[0].spaces[0]
  room.name = 'Corner'
  const scene = unitScene(d)
  const plan = scene.project({ view: 'plan', labelPlacement: 'clear' })
  const [x, y, r, b] = plan.roomLabels[0].box
  assert.ok(
    Math.abs(
      intersectionArea(plan.polygon(room.id), rect2(x, y, r - x, b - y)) - (r - x) * (b - y),
    ) < 0.001,
  )
  assert.equal(
    scene.render({ view: 'plan' }),
    scene.render({ view: 'plan', labelPlacement: 'center' }),
  )
  assert.deepEqual(
    scene.project({ view: 'plan', labelPlacement: 'clear', labels: false }).roomLabels,
    [],
  )
  assert.throws(() => scene.project({ view: 'plan', labelPlacement: 'bad' }), /label placement/)
  room.name = 'Very long name '.repeat(5)
  const clipped = unitScene(d).project({ view: 'plan', labelPlacement: 'clear' })
  assert.deepEqual(clipped.roomLabels, [{ id: room.id }])
  assert.ok(!clipped.svg.includes(room.name))
})

test('linked plan reuses unchanged rooms and wall outlines across edits and invalidates changes in selection, openings and style', () => {
  const doc = family(),
    scene = unitScene(doc)
  const opts = { view: 'floor', selected: 'l0-s0-i0', labelPlacement: 'clear' }
  const initial = scene.render(opts)
  let next = scene.edit({ action: 'move', id: opts.selected, x: 1.8 })
  const m = doc.levels[0].spaces.length
  equivalent(next, opts)
  assert.deepEqual(next.workStats().plan, { builtRooms: 1, reusedRooms: m - 1, reusedWalls: true })
  equivalent(next, { ...opts, selected: 'l0-hall' })
  assert.equal(next.workStats().plan.builtRooms, 2)
  equivalent(next, { ...opts, selected: 'l0-hall', route: ['l0-hall'] })
  assert.equal(next.workStats().plan.builtRooms, 1)
  for (const detail of [
    { rotation: 181 },
    { style: 'minimal' },
    { furnished: false },
    { labels: false },
    { labelPlacement: 'center' },
  ]) {
    equivalent(next, { ...opts, ...detail })
    assert.equal(next.workStats().plan.reusedRooms, 0)
  }
  equivalent(next, opts)
  const op = doc.levels[0].openings.find((o) => o.kind === 'window')
  next = next.edit({ action: 'removeOpening', id: op.id })
  equivalent(next, opts)
  assert.equal(next.workStats().plan.reusedWalls, false)
  assert.equal(scene.render(opts), initial)
})
test('overlapping plan fixtures are picked in visible depth order after rotation and local edits', () => {
  const d = importPlan('<svg><rect id="hall" width="7" height="6"/></svg>')
  const room = d.levels[0].spaces[0]
  room.items = [fixture('plant', 'near', 2.03, 2), fixture('plant', 'far', 2, 2)]
  const scene = unitScene(d)
  function check(model, rotation, id) {
    const view = model.project({ view: 'floor', rotation })
    assert.equal(view.hit(...view.point({ element: 'far' })).element, id)
  }
  check(scene, 0, 'near')
  check(scene, 180, 'far')
  check(scene.edit({ action: 'move', id: 'near', x: 1.98 }), 180, 'near')
})
