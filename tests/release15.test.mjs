import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createScene,
  createSiteMeshModel,
  createWorkspace,
  unitScene,
  apartment,
} from '../src/index.js'
import { courtyard } from '../examples/courtyard.mjs'
import { residence } from '../examples/spatial.mjs'
const key = 'birch/w0/floor/f0/apartment/a',
  second = key.replace('/f0/', '/f1/'),
  target = 'cedar/w0/floor/f0/apartment/vacant'
const ids = (p) => p.clusters.flatMap((m) => m.ids).sort()
const root = (id, host = 'l0-s0') => id + '/unit/' + host

test('each standalone unit inherits only its own three site badges, including pick IDs', () => {
  const d = residence(),
    saved = structuredClone(d)
  for (const scene of [createScene(d), createSiteMeshModel(d)]) {
    assert.equal(scene.openApartment('absent'), undefined)
    for (const [i, id] of Object.keys(d.interiors).entries()) {
      const u = scene.openApartment(id),
        raw = scene.openApartment(id, { inherit: false })
      assert.equal(u, scene.openApartment(id))
      assert.equal(raw.document().attachments.length, 0)
      assert.equal(scene.document().interiors[id].attachments.length, 0)
      const expected = ['B', 'K', 'L'].map((k) => k + (i + 1))
      assert.deepEqual(
        u
          .document()
          .attachments.map((a) => a.id)
          .sort(),
        expected,
      )
      for (const view of ['floor', 'isometric']) {
        const p = u.project({ view, rotation: 23, aggregate: 'individual' })
        assert.deepEqual(ids(p), expected)
        for (const m of p.clusters) assert.deepEqual(p.hit(m.x, m.y), { attachments: m.ids })
      }
      assert.deepEqual(u.inspectRemoval('l0-s0').attachments, ['L' + (i + 1)])
      const copy = u.document()
      copy.attachments[0].object = 'changed'
      copy.overlays.length = 0
      assert.equal(u.document().overlays.length, 3)
      assert.equal(u.document().attachments[0].object, d.attachments[3 * i].object)
      assert.deepEqual(ids(unitScene(JSON.parse(JSON.stringify(u.document()))).project()), expected)
    }
  }
  assert.deepEqual(d, saved)
})
test('native annotations survive site ID collisions, ambiguous aliases and local geometry names', () => {
  const d = residence(),
    u = d.interiors[key]
  const a = { id: 'L1', object: 'Local device', anchor: { element: 'l0-hall' } }
  u.attachments.push(a)
  u.overlays.push({ type: 'marker', attachment: 'L1' })
  for (const id of ['l0-s0', 'site_1_L1']) {
    d.attachments.push({ id, object: 'external ' + id, anchor: { element: root(key) } })
    d.overlays.push({ type: 'badge', attachment: id, text: 'G' })
  }
  d.overlays.push({ type: 'connection', from: 'L1', to: 'l0-s0' })
  const scene = createScene(d),
    view = scene.openApartment(key),
    m = view.document()
  const renamed = m.attachments.find((v) => v.siteAttachmentId === 'L1')
  const geom = m.attachments.find((v) => v.siteAttachmentId === 'l0-s0')
  assert.equal(m.attachments.length, 6)
  assert.equal(new Set(m.attachments.map((v) => v.id)).size, 6)
  assert.equal(m.attachments[0].object, 'Local device')
  assert.notEqual(renamed.id, 'site_1_L1')
  assert.equal(m.overlays.at(-1).from, renamed.id)
  assert.equal(m.overlays.at(-1).to, geom.id)
  assert.equal(ids(view.project({ aggregate: 'individual' })).length, 6)
  assert.deepEqual(createSiteMeshModel(d).openApartment(key).document(), m)
})
test('only fully local routes, area overlays and point markers cross into an apartment', () => {
  const d = residence()
  d.overlays.push(
    { type: 'region', element: root(key) },
    { type: 'boundary', element: root(second) },
    { type: 'heatmap', element: root(key, 'l0-s2'), value: 0.55 },
    { type: 'highlight', element: key },
    { type: 'connection', from: 'K1', to: 'L1' },
    { type: 'connection', from: 'K1', to: 'L2' },
    { type: 'path', via: ['L1', 'K2', 'B1'] },
    { type: 'dimension', via: ['L1', 'K1', 'B1'] },
    { type: 'icon', attachment: 'B1', hidden: true, path: 'M1 2L5 6Z' },
  )
  const v = createScene(d).openApartment(key),
    m = v.document()
  assert.deepEqual(
    m.overlays.slice(3).map((o) => o.type),
    ['region', 'heatmap', 'highlight', 'connection', 'dimension', 'icon'],
  )
  assert.deepEqual(
    m.overlays.slice(3, 6).map((o) => o.element),
    ['l0-s0', 'l0-s2', m.id],
  )
  assert.deepEqual(ids(v.project()), ['B1', 'K1', 'L1'])
  assert.equal(v.project({ overlays: [] }).clusters.length, 0)
  assert.equal(v.document().overlays.length, 9)
})
test('local coordinates are unchanged by placement and unmarked attachments remain queryable', () => {
  const d = residence()
  d.buildings[0].rotation = 47
  const unit = d.interiors[key],
    fixture = unit.levels[0].spaces.flatMap((r) => r.items)[0]
  const extra = [
    { element: 'l0', mode: 'relative', x: 0.4, y: 0.3, z: 0.5 },
    { element: fixture.id, mode: 'named', name: 'ceiling-center' },
    { element: unit.levels[0].openings[0].id, mode: 'surface', u: 0.25, v: 0.5 },
    { element: 'l0-s0', mode: 'wall', edge: 0, u: 0.4, v: 0.6, offset: 0.12 },
  ]
  for (const [i, a] of extra.entries())
    d.attachments.push({
      id: 'extra' + i,
      object: 'device',
      anchor: { ...a, element: root(key, a.element) },
    })
  const scene = createScene(d),
    v = scene.openApartment(key),
    refs = v.document().attachments.slice(3)
  assert.deepEqual(
    refs.map((a) => a.anchor),
    extra,
  )
  assert.equal(v.project().clusters.length, 3)
  const original = scene.openApartment(key, { inherit: false })
  for (const a of refs) assert.deepEqual(v.resolve(a.anchor), original.resolve(a.anchor))
})
test('direct slot references map proportions onto entry-level bounds', () => {
  const d = residence()
  d.attachments.push({
    id: 'slotTag',
    object: 'Meter',
    anchor: { element: key, mode: 'relative', x: 0.4, y: 0.25, z: 0.7 },
  })
  d.overlays.push({ type: 'marker', attachment: 'slotTag' })
  for (const s of [createScene(d), createSiteMeshModel(d)]) {
    const u = s.openApartment(key)
    const a = u.document().attachments.at(-1).anchor
    assert.equal(a.element, 'l0')
    for (const k of ['x', 'y', 'z'])
      assert.ok(Math.abs(a[k] - d.attachments.at(-1).anchor[k]) < 1e-8)
    assert.ok(ids(u.project()).includes('slotTag'))
  }
})
test('new snapshots reindex ownership after a device moves, old projections remain valid', () => {
  const scene = createScene(residence()),
    prior = scene.openApartment(key)
  const moved = scene.move('L1', { element: root(second, 'l0-hall') })
  assert.deepEqual(ids(moved.openApartment(key).project()), ['B1', 'K1'])
  assert.deepEqual(ids(moved.openApartment(second).project()), ['B2', 'K2', 'L1', 'L2'])
  assert.deepEqual(ids(prior.project()), ['B1', 'K1', 'L1'])
  const local = prior.move('L1', { element: 'l0-hall' })
  assert.equal(local.document().attachments[0].anchor.element, 'l0-hall')
  assert.equal(prior.document().attachments[0].anchor.element, 'l0-s0')
})
test('site mesh edit retains native records and never writes inherited data into the stored interior', () => {
  const d = residence(),
    m = createSiteMeshModel(d),
    old = m.openApartment(key)
  const fixture = old.document().levels[0].spaces.flatMap((s) => s.items ?? [])[0]
  for (let j = 0; j < 2; j++) {
    m.editApartment(key, {
      action: 'move',
      id: fixture.id,
      rotation: fixture.rotation + 180 * (j + 1),
    })
    const u = m.openApartment(key)
    assert.notEqual(u, old)
    assert.deepEqual(ids(u.project()), ['B1', 'K1', 'L1'])
    assert.deepEqual(
      m.document().interiors[key],
      m.openApartment(key, { inherit: false }).document(),
    )
    assert.equal(m.document().interiors[key].attachments.length, 0)
    assert.equal(m.document().overlays.length, 9)
    assert.equal(m.document().attachments.length, 9)
  }
})
test('inherited references follow apartment transfers and workspace history', () => {
  const ws = createWorkspace(courtyard())
  const prior = ws.scene().openApartment(key)
  assert.ok(ws.transfer(key, target).applied)
  assert.equal(ws.scene().openApartment(key), undefined)
  assert.deepEqual(ids(ws.scene().openApartment(target).project()), ['B1', 'K1', 'L1'])
  assert.equal(ws.document().interiors[target].attachments.length, 0)
  assert.ok(ws.undo())
  assert.deepEqual(ws.scene().openApartment(key).document(), prior.document())
  assert.ok(ws.redo())
  assert.deepEqual(ids(ws.scene().openApartment(target).project()), ['B1', 'K1', 'L1'])
})
test('multi-level attachments are scoped to their corresponding local levels', () => {
  const d = residence(),
    u = apartment('maisonette')
  d.interiors = { [key]: u }
  delete d.placements
  delete d.buildings[0].wings[0].cores
  d.attachments = u.levels.map((l, i) => ({
    id: 'm' + i,
    object: l.name,
    anchor: { element: root(key, l.spaces[0].id) },
  }))
  d.overlays = d.attachments.map((a) => ({ type: 'marker', attachment: a.id }))
  const v = createScene(d).openApartment(key)
  for (const [i, l] of u.levels.entries())
    assert.deepEqual(ids(v.project({ floor: l.id })), ['m' + i])
  assert.deepEqual(ids(v.project({ view: 'exploded' })), ['m0', 'm1'])
})
