import test from 'node:test'
import assert from 'node:assert/strict'
import {
  block,
  site,
  createWorkspace,
  createSpatialIndex,
  createSiteMeshModel,
  createScene,
  meshCamera,
  pickSiteMesh,
  roofs,
} from '../src/index.js'
import { area, rect2, contains, intersectionArea, spin } from '../src/engine/polygon.js'
import { coreParts } from '../src/engine/circulation.js'
import { compile } from '../src/engine/geometry.js'
import { residence } from '../examples/spatial.mjs'
import { siteStore } from '../src/engine/siteMesh.js'
import { rasterSite } from '../src/renderers/siteRaster.js'

const floor = 'birch/w0/floor/f0'
const w = (d) => d.buildings[0].wings[0]
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b)
function polygonSite() {
  const d = site([block('home', 'rectangle', { rotation: 37 })])
  const wing = w(d)
  wing.footprint = [
    [0, 0],
    [24, 0],
    [24, 14],
    [14, 14],
    [14, 10],
    [10, 10],
    [10, 14],
    [0, 14],
  ]
  wing.model.floors[0].voids = [
    {
      id: 'atrium',
      polygon: [
        [3, 3],
        [8, 3],
        [8, 6],
        [5, 6],
        [5, 8],
        [3, 8],
      ],
    },
    {
      id: 'service',
      polygon: [
        [18, 1],
        [17, 3],
        [21, 4],
        [22, 2],
      ],
    },
  ]
  return d
}
test('semi-open returns and lift only pierce floors above their source', () => {
  const d = residence(),
    q = createSpatialIndex(d)
  const base = q.slab('birch/w0/basement')
  close(base.netArea, 240)
  assert.equal(base.openings.length, 0)
  const s = q.slab(floor)
  close(s.netArea, 226.122)
  assert.equal(s.openings.length, 2)
  close(q.slab('birch/w0/floor/f1').elevation, 3.1)
  assert.deepEqual(
    q.locate(q.world(floor, [17, 4, 1])).map((e) => e.kind),
    ['core', 'wing'],
  )
  assert.ok(q.locate(q.world(floor, [17, 2.2, 1])).some((e) => e.id === floor))
  s.cells[0][0][0] = 200
  s.openings.length = 0
  assert.equal(q.slab(floor).openings.length, 2)
  assert.notEqual(q.slab(floor).cells[0][0][0], 200)
  assert.throws(() => q.slab('birch/w0'), /Expected a floor/)
})
test('actual stair elevations, landing and tread count follow nonuniform floors', () => {
  const d = residence(),
    core = w(d).cores[0]
  for (const height of [2.4, 2.85, 3.1, 4.35]) {
    const rows = []
    coreParts(core, 1, height, (p, z, h, fill, role) => rows.push({ p, z, h, role }))
    const t = rows.filter((v) => v.role === 'tread')
    assert.equal(t.length, 2 * Math.ceil(height / 0.36))
    t.forEach(({ z, h }, i) => close(z + h, ((i + 1) * height) / t.length))
    const turn = rows.find((v) => v.role === 'turn')
    close(turn.z + turn.h, height / 2)
    assert.ok(t.at(-1).p[0][0] > t[0].p[0][0])
    close(t.at(-1).p[0][1], t[0].p[0][1])
  }
  const s = createScene(d)
  assert.match(s.render({ view: 'apartment', floor: 'f1' }), /data-part="tread"/)
  assert.doesNotMatch(s.render({ view: 'apartment', floor: 'f2' }), /data-part="tread"/)
  assert.doesNotMatch(s.render({ view: 'exploded', cores: false }), /data-part="tread"/)
})
test('concave floors with rotated and non-convex holes conserve area with no overlapping cells', () => {
  const d = polygonSite(),
    c = compile(d),
    id = 'home/w0/floor/f0',
    q = createSpatialIndex(d),
    s = q.slab(id)
  const measure = (ps) => ps.reduce((a, p) => a + area(p), 0)
  close(s.grossArea, 320)
  close(s.netArea, 320 - 19 - 9)
  close(measure(s.cells), s.netArea)
  for (const [i, p] of s.cells.entries()) {
    assert.ok(area(p) > 0)
    for (const other of s.cells.slice(i + 1)) close(intersectionArea(p, other), 0)
    for (const h of s.openings) close(intersectionArea(h.polygon, p), 0)
  }
  const parts = [...c.elements.values()].filter(
    (e) => e.floor?.id === id && ['room', 'stairs'].includes(e.kind),
  )
  close(
    parts.reduce((a, e) => a + measure(e.cells), 0),
    s.netArea,
  )
  const hole = q.world(id, [4, 4, 1])
  assert.deepEqual(
    q.locate(hole).map((e) => e.kind),
    ['wing'],
  )
  assert.deepEqual(
    q
      .locate(q.world(id, [6, 7, 1]))
      .filter((e) => e.kind === 'floor')
      .map((e) => e.id),
    [id],
  )
})
test('floor coordinate inversion and actual empty hit regions agree with exported even-odd overlays', () => {
  const d = polygonSite(),
    id = 'home/w0/floor/f0',
    s = createScene(d)
  for (const rotation of [-179.25, 0, 45, 91.7, 240]) {
    const p = s.project({ view: 'floor', rotation, overlays: [{ type: 'highlight', element: id }] })
    const point = p.floorFrame.toDrawing([4, 4])
    p.floorFrame.toFloor(point).forEach((n) => close(n, 4))
    assert.equal(p.hit(...point), null)
    assert.equal(p.polygons(id).length, 3)
    assert.match(p.layers.overlay, /fill-rule="evenodd"/)
    assert.equal(p.floorFrame.id, id)
    assert.ok(p.hit(...p.floorFrame.toDrawing([1, 1])))
    assert.throws(() => p.floorFrame.toDrawing([NaN, 0]))
  }
  assert.equal(s.project({ view: 'apartment' }).floorFrame, undefined)
})
test('lift and stair apertures cannot be filled by a presentation toggle', () => {
  const s = createScene(residence())
  for (const enabled of [true, false]) {
    const p = s.project({ view: 'floor', cores: enabled })
    const hit = p.hit(...p.floorFrame.toDrawing([17, 4]))
    assert.deepEqual(hit, enabled ? { element: 'birch/w0/core/s1' } : null)
  }
})
test('anchor conflict refuses a cut without changing history and allows explicit remapping', () => {
  const d = residence()
  d.attachments.push({
    id: 'extra',
    object: 'Point',
    anchor: { element: floor, mode: 'local', x: 1, y: 2, z: 0 },
  })
  const ws = createWorkspace(d),
    edit = (d) => {
      w(d).model.floors[0].voids = [{ id: 'p', polygon: rect2(0.4, 1, 1, 3) }]
    }
  const result = ws.transact(edit)
  assert.equal(result.valid, false)
  assert.equal(result.changes.find((r) => r.id === 'extra').status, 'invalid')
  assert.equal(ws.revision(), 0)
  assert.equal(ws.undo(), false)
  const target = { element: floor, mode: 'local', x: 1.75, y: 2, z: 0 }
  assert.equal(ws.transact(edit, { remap: { extra: target } }).applied, true)
  close(ws.query().slab(floor).netArea, 223.122)
  ws.undo()
  close(ws.query().slab(floor).netArea, 226.122)
  ws.redo()
  close(ws.query().slab(floor).netArea, 223.122)
})
test('invalid opening shapes, intersections and duplicate identifiers fail closed', () => {
  const ws = createWorkspace(residence()),
    ref = ws.document()
  for (const voids of [
    null,
    {},
    [
      {
        id: 'q',
        polygon: [
          [1, 1],
          [1, 3],
          [1, 1],
        ],
      },
    ],
    [{ id: 'outside', polygon: rect2(-1, 1, 2, 2) }],
    [{ id: 'edge', polygon: rect2(0, 1, 1, 2) }],
    [{ id: 'core', polygon: rect2(17, 4, 1, 1) }],
    [{ id: 'room', polygon: rect2(4, 4, 1, 1) }],
    [
      { id: 'one', polygon: rect2(0.5, 1, 1, 2) },
      { id: 'two', polygon: rect2(1, 2, 1, 2) },
    ],
    [
      { id: 'one', polygon: rect2(0.5, 1, 1, 1) },
      { id: 'one', polygon: rect2(0.5, 4, 1, 1) },
    ],
  ]) {
    assert.equal(
      ws.transact((d) => {
        w(d).model.floors[0].voids = voids
      }).applied,
      false,
    )
    assert.deepEqual(ws.document(), ref)
  }
})
test('unlinked rotated openings stay clear over a deterministic shape sweep', () => {
  for (let i = 0; i < 24; i++) {
    const d = site([block('house', 'rectangle', { rotation: i * 37.25 })]),
      id = 'house/w0/floor/f0'
    const p = rect2(-2, -1.5, 4, 3).map((q) => spin(q, i * 17.3).map((a, j) => a + [8, 7][j]))
    w(d).model.floors[0].voids = [{ id: 'cut', polygon: p }]
    const q = createSpatialIndex(d),
      slab = q.slab(id)
    close(slab.netArea, 324)
    assert.ok(!slab.cells.some((cell) => contains(cell, [8, 7])))
    assert.deepEqual(
      q.locate(q.world(id, [8, 7, 2])).map((e) => e.kind),
      ['wing'],
    )
  }
})
function roofSite(roof = 'flat') {
  const d = site([
    block('one', 'rectangle', { roof, rotation: 11 }),
    block('two', 'rectangle', { x: 40 }),
  ])
  w(d).mounts = [{ id: 'panel', kind: 'solar', x: 12, y: 7, width: 8, depth: 4, rotation: 24 }]
  return d
}
const ref = 'one/w0/mount/panel'
test('a mount across a ridge has the same plan area on each roof family', () => {
  for (const r of roofs) {
    const d = roofSite(r),
      m = createSiteMeshModel(d).mesh()
    const pieces = m.chunks.find((p) => p.id === 'one').mounts.filter((k) => k.footprint)
    close(
      pieces.reduce((a, k) => a + area(k.footprint), 0),
      32,
    )
    assert.ok(pieces.every((k) => k.id === ref))
    const svg = createScene(d).project({ view: 'plan' })
    close(svg.polygons(ref).reduce((a, p) => a + area(p), 0) / 100, 32, 0.03)
    assert.deepEqual(svg.hit(...svg.point({ element: ref })), { element: ref })
  }
})
test('mount picks agree with the depth buffer and selection is scoped to the building', () => {
  const d = roofSite(),
    model = createSiteMeshModel(d)
  const m = model.mesh({ building: 'one' })
  for (const angle of [0, 31, 104, 197]) {
    const { depth, camera } = rasterSite(m, angle, 480, 320),
      p = model.project(m, camera, 480, 320)
    const [x, y] = p.point({ element: ref }).map(Math.floor)
    const hit = pickSiteMesh(m, camera, 480, 320, x + 0.5, y + 0.5)
    assert.equal(hit.element, ref)
    close(hit.depth, depth[y * 480 + x], 1e-5)
    assert.ok(p.polygons(ref).length)
  }
  const n = model.mesh({ building: 'two' }),
    v = model.project(n, meshCamera(n, 0, 480, 320), 480, 320)
  assert.deepEqual(v.polygons(ref), [])
  assert.equal(v.point({ element: ref }), null)
})
test('editing roof equipment alone retains the shell, invalidates the right chunk and preserves attachments', () => {
  const d = roofSite('gabled')
  d.attachments.push({ id: 'sensor', object: 'External reference', anchor: { element: ref } })
  const store = siteStore(d, true),
    m = store.model,
    a = m.mesh()
  const before = store.cacheStats()
  const edit = m.updateWing('one', 'w0', { mounts: [{ ...w(d).mounts[0], x: 10 }] })
  const b = m.mesh()
  assert.equal(edit.rebuiltBuildings, 1)
  assert.deepEqual(edit.changedWings, ['w0'])
  assert.equal(store.cacheStats().solidBuilds, before.solidBuilds)
  assert.notEqual(a, b)
  assert.equal(a.chunks.at(-1), b.chunks.at(-1))
  assert.notDeepEqual(a.opaque, b.opaque)
  assert.deepEqual(b.opaque, createSiteMeshModel(m.document()).mesh().opaque)
  assert.throws(() => m.updateWing('one', 'w0', { mounts: [] }), /Unknown element/)
  assert.equal(m.mesh(), b)
})
test('facade bands affect SVG and geometry while floor voids leave the exterior unchanged', () => {
  const d = roofSite(),
    m = createSiteMeshModel(d),
    first = m.mesh()
  m.updateWing('one', 'w0', { facade: true })
  const decorated = m.mesh()
  assert.ok(decorated.vertexCount > first.vertexCount)
  assert.match(createScene(m.document()).render(), /data-part="facade"/)
  assert.deepEqual(decorated.opaque, createSiteMeshModel(m.document()).mesh().opaque)
  assert.equal(
    m.updateFloor('one', 'w0', 'f0', { voids: [{ id: 'h', polygon: rect2(2, 2, 2, 2) }] })
      .changedBytes,
    0,
  )
  assert.equal(m.mesh(), decorated)
  assert.throws(() => m.updateWing('one', 'w0', { facade: 'yes' }), /facade/)
})
