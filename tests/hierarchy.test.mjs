import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import {
  unitScene,
  createUnitMeshModel,
  apartment,
  templates,
  fixture,
  importPlan,
  createSiteMeshModel,
  site,
  block,
} from '../src/index.js'
import { rasterSite } from '../src/renderers/siteRaster.js'
import { siteStore } from '../src/engine/siteMesh.js'
const family = () => apartment('family', { balcony: 'corner', rail: 'glass' })
function equalMesh(a, b) {
  for (const k of [
    'opaque',
    'transparent',
    'centers',
    'origin',
    'bounds',
    'surfaceCount',
    'vertexCount',
    'opaqueCount',
  ])
    assert.deepEqual(a[k], b[k], k)
  assert.deepEqual(
    a.chunks.map((p) => p.id),
    b.chunks.map((p) => p.id),
  )
}
function fresh(model, options) {
  const a = model.mesh(options),
    b = createUnitMeshModel(model.document()).mesh(options)
  equalMesh(a, b)
  return a
}
test('all generated apartment templates retain unchanged chunks and match independent compilation', () => {
  for (const key of Object.keys(templates)) {
    const d = apartment(key, { balcony: 'corner', rail: 'glass' }),
      m = createUnitMeshModel(d)
    const l = d.levels[0],
      item = l.spaces.flatMap((s) => s.items ?? [])[0]
    const before = m.mesh(),
      snapshot = before.opaque.slice()
    const changed = m.edit({ id: item.id, action: 'move', rotation: item.rotation + 180 })
    assert.equal(changed.rebuiltChunks, 1, key)
    assert.equal(changed.retainedChunks, before.chunks.length - 1)
    const after = fresh(m)
    assert.equal(before.transparent, after.transparent)
    assert.equal(before.centers, after.centers)
    for (const [i, p] of after.chunks.entries())
      assert.equal(p === before.chunks[i], p.element !== item.id)
    assert.deepEqual(before.opaque, snapshot)
    for (const rotation of [0, 73, -130, 360])
      fresh(m, { rotation, view: 'cutaway', walls: 'auto' })
    fresh(m, { walls: 'off', furnished: false })
  }
})
test('level switching preserves warmed geometry and edits to inactive or hidden fixtures skip active draws', () => {
  const d = apartment('maisonette'),
    m = createUnitMeshModel(d)
  const [a, b] = d.levels,
    up = { floor: b.id },
    i = b.spaces.flatMap((r) => r.items ?? [])[0]
  const second = m.mesh(up),
    first = m.mesh()
  const change = m.edit({ action: 'move', id: i.id, rotation: 180 + i.rotation })
  assert.equal(change.visibleChanged, false)
  assert.equal(change.changedBytes, 0)
  assert.equal(change.retained.levels, 1)
  assert.equal(m.mesh(), first)
  const result = fresh(m, up)
  assert.equal(
    result.chunks.filter((c) => second.chunks.includes(c)).length,
    second.chunks.length - 1,
  )
  const hidden = m.mesh({ ...up, furnished: false })
  assert.equal(m.edit({ action: 'move', id: i.id, rotation: i.rotation }).visibleChanged, false)
  assert.equal(m.mesh({ ...up, furnished: false }), hidden)
  equalMesh(m.mesh(up), second)
  assert.equal(m.mesh({ floor: a.id }), first)
  const scene = unitScene(d),
    opt = { view: 'exploded', walls: 'full', rotation: 22 }
  const old = scene.render(opt),
    updated = scene.edit({ action: 'levelHeight', id: b.id, height: b.height + 0.21 })
  assert.equal(updated.retention().levels, 1)
  assert.equal(updated.render(opt), unitScene(updated.document()).render(opt))
  assert.notEqual(updated.render(opt), old)
  assert.equal(scene.render(opt), old)
})
test('edit refusal preserves revision, vectors, anchors and live geometry', () => {
  const d = family(),
    bed = d.levels[0].spaces[1].items[0]
  d.attachments = [
    { id: 'ref', object: 'seat', anchor: { element: bed.id, mode: 'local', x: 0.45, y: 0, z: 0 } },
  ]
  d.overlays = [{ type: 'badge', attachment: 'ref', text: 'B' }]
  const m = createUnitMeshModel(d),
    mesh = m.mesh(),
    snapshot = m.document()
  for (const cmd of [
    { action: 'remove', id: bed.id },
    { action: 'move', id: bed.id, width: 0.1 },
    { action: 'levelHeight', id: 'l0', height: 0 },
    { action: 'move', id: bed.id, x: -40 },
    { action: 'finish', id: 'l0-hall', rail: 'glass' },
    { action: 'finish', id: 'l0-hall', kind: 'balcony' },
    { action: 'finish', id: 'l0-hall', name: '' },
    { action: 'move', id: 'gone', x: 1 },
  ]) {
    assert.throws(() => m.edit(cmd))
    assert.equal(m.mesh(), mesh)
    assert.deepEqual(m.document(), snapshot)
  }
  const edit = m.edit({ action: 'move', id: bed.id, x: bed.x + 0.01 })
  assert.equal(edit.revision, 1)
  assert.equal(edit.changedBytes, 6048)
  const after = fresh(m)
  assert.deepEqual(
    rasterSite(after, 27, 321, 277).pixels,
    rasterSite(createUnitMeshModel(m.document()).mesh(), 27, 321, 277).pixels,
  )
})
test('renaming a room reuses all geometry, balcony changes only affect local segments', () => {
  const d = family(),
    m = createUnitMeshModel(d),
    a = m.mesh()
  const e = m.edit({ action: 'finish', id: 'l0-hall', name: 'New entrance' })
  assert.equal(e.retained.levels, 1)
  assert.equal(e.rebuiltChunks, 0)
  assert.equal(m.mesh(), a)
  assert.match(unitScene(m.document()).render({ view: 'plan' }), /New entrance/)
  const balcony = d.levels[0].spaces.find((r) => r.kind === 'balcony')
  const change = m.edit({ action: 'finish', id: balcony.id, rail: 'concrete' })
  assert.equal(change.retained.fixtures, e.retained.fixtures)
  assert.ok(change.rebuiltChunks > 0 && change.rebuiltChunks < 10)
  const b = fresh(m)
  assert.ok(b.chunks.filter((c) => !a.chunks.includes(c)).every((p) => p.element === balcony.id))
  assert.ok(a.transparent.length > b.transparent.length)
  m.edit({ action: 'finish', id: 'l0-hall', kind: 'living' })
  fresh(m)
  m.edit({ action: 'levelHeight', id: 'l0', height: 3.1 })
  fresh(m, { walls: 'full' })
})
test('opening splits, new rooms, removals and changed origins produce cold-equivalent geometry', () => {
  const d = importPlan('<svg><rect id="hall" width="3" height="3"/></svg>')
  const model = createUnitMeshModel(d),
    opt = { walls: 'full' },
    old = model.mesh(opt)
  for (const cmd of [
    {
      action: 'addRoom',
      id: 'l0',
      room: {
        id: 'guest',
        kind: 'wc',
        polygon: [
          [3, 0],
          [5, 0],
          [5, 3],
          [3, 3],
        ],
      },
    },
    {
      action: 'addOpening',
      id: 'l0',
      opening: { id: 'd', kind: 'door', a: 'hall', b: 'guest', start: [3, 1], end: [3, 2] },
    },
    { action: 'place', id: 'guest', item: fixture('plant', 'new', 4, 1.3) },
    { action: 'remove', id: 'new' },
    { action: 'removeOpening', id: 'd' },
    {
      action: 'reshape',
      id: 'guest',
      polygon: [
        [3, 0],
        [6, 0],
        [5, 3],
        [3, 3],
      ],
    },
    { action: 'removeRoom', id: 'guest' },
  ]) {
    model.edit(cmd)
    fresh(model, opt)
  }
  equalMesh(old, model.mesh(opt))
})
test('wing dependency reuse stops at a shared solid, stable floor and room edits skip the union', () => {
  const d = site([block('west', 'L', { roof: 'gabled' }), block('east', 'T', { x: 40 })]),
    store = siteStore(d, true),
    m = store.model
  const first = m.mesh(),
    before = store.cacheStats()
  const b = m.document().buildings[0],
    [wing] = b.wings,
    f = wing.model.floors[0],
    r = f.rooms[0]
  const a = m.updateRoom('west', wing.id, f.id, r.id, { name: 'Lounge', kind: 'dining' })
  assert.equal(a.changedBytes, 0)
  assert.equal(a.retainedWings, b.wings.length)
  assert.equal(m.mesh(), first)
  m.updateFloor('west', wing.id, f.id, { name: 'Entry' })
  assert.equal(m.mesh(), first)
  assert.deepEqual(store.cacheStats(), before)
  const patch = m.updateWing('west', wing.id, { roof: 'flat' })
  assert.deepEqual(patch.changedWings, [wing.id])
  assert.equal(store.cacheStats().inputWingBuilds - before.inputWingBuilds, 1)
  assert.equal(store.cacheStats().inputWingReuses - before.inputWingReuses, b.wings.length - 1)
  assert.equal(store.cacheStats().solidBuilds - before.solidBuilds, 1)
  const after = m.mesh()
  assert.equal(
    after.chunks.find((p) => p.id === 'east'),
    first.chunks.find((p) => p.id === 'east'),
  )
  assert.deepEqual(after.opaque, createSiteMeshModel(m.document()).mesh().opaque)
  assert.throws(() => m.updateWing('west', wing.id, { id: 'x' }))
  assert.throws(() => m.updateRoom('west', wing.id, f.id, 'absent', { name: 'X' }))
  assert.throws(() => m.updateFloor('west', wing.id, f.id, { rooms: [] }))
  assert.equal(m.mesh(), after)
  assert.equal(m.updateBuilding('west', { rotation: 13 }).retainedWings, 0)
})
test('linked apartment edits keep surrounding site intact and preserve earlier snapshots', () => {
  const d = JSON.parse(readFileSync('examples/linked.json')),
    m = createSiteMeshModel(d),
    a = m.mesh()
  const id = Object.keys(d.interiors)[0],
    old = m.openApartment(id)
  assert.equal(m.openApartment('other'), undefined)
  assert.equal(m.openApartment(id), old)
  const i = old.document().levels[0].spaces.flatMap((r) => r.items ?? [])[0]
  const cmd = { action: 'move', id: i.id, rotation: i.rotation + 180 }
  assert.throws(() => m.editApartment(id, { ...cmd, x: -60 }))
  assert.equal(m.openApartment(id), old)
  assert.equal(m.editApartment(id, cmd).revision, 1)
  assert.equal(m.mesh(), a)
  assert.deepEqual(m.document().interiors[id], old.edit(cmd).document())
  assert.notEqual(m.openApartment(id), old)
  assert.throws(() => m.updateRoom('home', 'w0', 'f0', 'r0-0', { apartment: 'other' }))
  assert.equal(m.updateFloor('home', 'w0', 'f0', { name: 'Entrance' }).revision, 2)
  assert.equal(m.mesh(), a)
})
