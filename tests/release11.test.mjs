import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  createWorkspace,
  createScene,
  createSiteMeshModel,
  createPortfolio,
  block,
  site,
  apartment,
  junction,
  unionWings,
  inspectSolid,
  renderEnvelope,
  readDXF,
  writeDXF,
  transformPlan,
} from '../src/index.js'
import { contains, area } from '../src/engine/polygon.js'
import { residence } from '../examples/spatial.mjs'
const key = 'birch/w0/floor/f0/apartment/a'
const wing = (d) => d.buildings[0].wings[0]
const close = (p, q) =>
  assert.ok(
    p.every((v, i) => Math.abs(v - q[i]) < 1e-6),
    JSON.stringify({ p, q }),
  )
const raise = (d) => {
  d.interiors[key].levels[0].height = 3.6
}
test('linked edit changes all six enclosing views, mesh and floor elevations', () => {
  const d = JSON.parse(readFileSync('examples/linked.json'))
  const id = Object.keys(d.interiors)[0]
  const m = createSiteMeshModel(d)
  const before = createScene(m.document())
  const old = m.mesh()
  m.editApartment(id, { action: 'levelHeight', id: 'l0', height: 3.2 })
  const current = createScene(m.document())
  assert.notDeepEqual(m.mesh().opaque, old.opaque)
  for (const view of ['site', 'section', 'floor', 'apartment', 'exploded', 'site-exploded']) {
    const out = current.render({ view })
    assert.notEqual(out, before.render({ view }), view)
    assert.equal(out, createScene(current.document()).render({ view }))
    assert.doesNotMatch(out, /NaN|Infinity|undefined/)
  }
})
test('concave floor partition is contained and covers the floor plate', () => {
  const b = junction('polygon'),
    w = b.wings[0],
    ws = createWorkspace(site([b]))
  const hosts = ws
    .scene()
    .elements()
    .filter((e) => e.id.startsWith('house/main/floor/f0/') && ['room', 'stairs'].includes(e.kind))
  assert.ok(hosts.length > 2)
  const q = ws.query()
  for (const { id } of hosts) {
    const pos = ws.scene().resolve({ element: id }).position
    assert.ok(contains(w.footprint, q.local('house/main', pos)))
    assert.ok(
      q.locate(pos).some((e) => e.id === id),
      id,
    )
  }
  for (let x = 0.35; x < w.width; x += 0.6)
    for (let y = 0.43; y < w.depth; y += 0.6) {
      const found = q.locate(q.world('house/main', [x, y, 1]))
      assert.equal(
        found.some((e) => ['room', 'stairs'].includes(e.kind)),
        contains(w.footprint, [x, y]),
      )
    }
})
test('a rotated neighbour keeps the first building solar grid and its own roof panels', () => {
  const a = block('west'),
    b = block('east', 'rectangle', { x: 38, rotation: 23.2 })
  const svg = createScene(site([a, b])).render()
  assert.equal(svg.match(/#244f7b/g).length, 15)
  assert.match(svg, /data-mount="solar"/)
  assert.match(renderEnvelope(b).svg, /data-mount="solar"/)
})
test('mounts are metric and limited to top plate, ridge coordinates respect setbacks', () => {
  const b = block('rise', 'rectangle', { floors: 2, roof: 'gabled', pitch: 45 })
  const w = b.wings[0]
  w.model.floors[0].height = 4
  w.model.floors[1].plate = [
    [4, 2],
    [20, 2],
    [20, 10],
    [4, 10],
  ]
  w.mounts = [{ id: 'p1', x: 10, y: 6, kind: 'solar', width: 1, depth: 2, rotation: 35 }]
  assert.ok(inspectSolid(unionWings(b)).closed)
  const sc = createScene(site([b]))
  close(sc.resolve({ element: 'rise/w0/mount/p1' }).position, [10, 6, 11])
  close(
    sc.resolve({ element: 'rise/w0/roof', mode: 'local', x: 10, y: 6, z: 0 }).position,
    [10, 6, 11],
  )
  assert.throws(
    () => sc.resolve({ element: 'rise/w0/roof', mode: 'local', x: 0, y: 0, z: 0 }),
    /footprint/,
  )
  assert.match(sc.render(), /data-mount="p1"/)
  w.mounts[0].x = 4
  assert.throws(() => createScene(site([b])), /outside plate/)
})
test('rotated unit, wing offsets, building and floor elevation compose invertibly', () => {
  const d = residence(),
    w = wing(d)
  d.buildings[0].rotation = 37.25
  w.x = 4
  w.y = 2
  w.z = 1.5
  w.width = 36
  w.depth = 40
  w.cores = []
  d.placements[key] = { x: 10, y: 3, rotation: 33 }
  const ws = createWorkspace(d),
    q = ws.query(),
    id = q.objects()[0].anchor.element
  const p = q.objects()[0].position
  const local = ws
    .scene()
    .openApartment(key)
    .resolve({ element: 'l0-s0', mode: 'named', name: 'ceiling-center' }).position
  close(q.unitToWorld(key, local), p)
  close(q.worldToUnit(key, p), local)
  close(q.world(id, q.local(id, p)), p)
  assert.ok(q.locate(p).some((x) => x.id === id))
  assert.ok(q.adjacent(id).length > 0)
  assert.ok(q.nearestWall(p).distance > 0)
  assert.equal(q.nearby(p, 0.001).length, 1)
  assert.equal(q.objects(key).length, 3)
  assert.throws(() => q.worldToUnit(id, p))
})
test('storey is either fixed or derived, and no transaction bypasses fit constraints', () => {
  const ws = createWorkspace(residence())
  const rev = ws.revision()
  const blocked = [
    (d) => {
      const f = wing(d).model.floors[0]
      delete f.heightSource
      f.height = 2
    },
    (d) => {
      d.placements[key].x = -1
    },
    (d) => {
      wing(d).cores[0].x = 3
    },
    (d) => {
      wing(d).cores[0].to = 3
    },
    (d) => {
      wing(d).model.floors[0].plate = [
        [0, 0],
        [4, 0],
        [4, 4],
        [0, 4],
      ]
    },
    (d) => {
      d.placements.invalid = { x: 1, y: 2 }
    },
    (d) => {
      d.interiors[key + '/bad'] = d.interiors[key]
    },
  ]
  for (const change of blocked) {
    const report = ws.transact(change)
    assert.equal(report.valid, false)
    assert.equal(ws.revision(), rev)
  }
  assert.equal(ws.preview(raise).changes.filter((c) => c.status === 'transformed').length, 9)
  assert.equal(ws.revision(), rev)
  const ok = ws.transact(raise, { expect: rev })
  assert.equal(ok.applied, true)
  assert.equal(wing(ws.document()).model.floors[0].height, 3.6)
  for (const r of ok.changes) close(r.after, [r.before[0], r.before[1], r.before[2] + 0.5])
  assert.throws(() => ws.transact(raise, { expect: rev }), /Stale/)
  assert.equal(ws.undo(), true)
  assert.equal(ws.redo(), true)
  assert.equal(ws.revision(), 3)
})
test('history and orphan handling are explicit, bounded and atomic', () => {
  const ws = createWorkspace(residence(), { history: 1 })
  const p = ws.query().objects()[0],
    target = ws.document().attachments[1].anchor
  const removed = (d) => {
    d.attachments.shift()
  }
  const bad = ws.transact(removed)
  assert.equal(bad.changes[0].status, 'orphaned')
  const ambiguous = ws.transact(() => {}, { remap: { L1: [p.anchor, target] } })
  assert.equal(ambiguous.changes[0].status, 'ambiguous')
  assert.equal(ws.revision(), 0)
  const unknown = ws.transact((d) => {
    d.attachments[0].anchor.element = 'unknown'
  })
  assert.equal(unknown.changes[0].status, 'orphaned')
  const ok = ws.transact(() => {}, { remap: { L1: target } })
  assert.equal(ok.changes[0].status, 'remapped')
  assert.equal(ws.query().objects()[0].anchor.element, target.element)
  ws.transact(raise)
  assert.ok(ws.undo())
  assert.ok(!ws.undo())
  ws.transact(raise)
  assert.ok(!ws.redo())
  const doc = ws.document()
  doc.attachments.length = 0
  assert.equal(ws.query().objects().length, 9)
})
test('stacked basements, stair and lift hosts resolve on their real spans', () => {
  const d = residence()
  wing(d).basements = [2.6, 2.4]
  wing(d).cores[0].from = -2
  const ws = createWorkspace(d),
    q = ws.query()
  assert.deepEqual(
    q.locate([27, 15, -4]).map((m) => m.kind),
    ['core', 'basement'],
  )
  for (const view of ['section', 'exploded', 'floor', 'apartment']) {
    const svg = ws.scene().render({ view, floor: 'basement2' })
    assert.match(svg, /birch\/w0\/core\/s1/)
    assert.doesNotMatch(svg, /NaN|Infinity/)
  }
  assert.throws(() => ws.scene().render({ view: 'section', cut: -100 }), /misses/)
})
test('DXF preserves room outlines, ids and balcony types, and rejects curves', () => {
  const d = apartment('family', { balcony: 'corner', rail: 'glass' })
  d.levels[0].spaces[0].name = 'Room'
  const text = writeDXF(d)
  const after = readDXF(text).levels[0]
  assert.equal(after.spaces.length, d.levels[0].spaces.length)
  for (const [i, r] of after.spaces.entries()) {
    const was = d.levels[0].spaces[i]
    assert.equal(r.id, was.id)
    assert.equal(r.kind, was.kind)
    assert.deepEqual(r.polygon, was.polygon)
    assert.equal(r.variant, was.variant)
  }
  assert.throws(() => readDXF(text.replace('LWPOLYLINE', 'ARC')))
  assert.throws(() => readDXF(text.replace('AcDbPolyline', 'AcDbPolyline\n42\n0.5')))
  const rotated = transformPlan(d, { rotation: 29, mirror: true, x: 1, y: 8 })
  close(
    rotated.levels[0].spaces.map((s) => area(s.polygon)),
    d.levels[0].spaces.map((s) => area(s.polygon)),
  )
})
test('DXF unordered segments and mm scale', () => {
  const lines = [
    [0, 0, 5000, 0],
    [5000, 3000, 0, 3000],
    [5000, 3000, 5000, 0],
    [0, 3000, 0, 0],
  ]
  const drawing = (ls) =>
    [
      0,
      'SECTION',
      2,
      'ENTITIES',
      ...ls.flatMap(([x, y, u, v]) => [0, 'LINE', 8, 'living__r1', 10, x, 20, y, 11, u, 21, v]),
      0,
      'ENDSEC',
      0,
      'EOF',
    ].join('\n')
  const result = readDXF(drawing(lines), { scale: 0.001 })
  assert.equal(area(result.levels[0].spaces[0].polygon), 15)
  assert.throws(() => readDXF(drawing(lines.slice(1)), { scale: 0.001 }))
  assert.throws(() => readDXF(drawing(lines)))
})
test('bounded portfolio retains local objects, evicts LRU and never mutates input', () => {
  const d = residence()
  d.buildings.push(
    block('b', 'rectangle', { x: 50, rotation: 90 }),
    block('c', 'rectangle', { x: 120 }),
  )
  d.overlays.push({ type: 'dimension', from: 'L1', to: 'K1' })
  const p = createPortfolio(d, { cacheSize: 2 })
  assert.equal(p.stats().builds, 0)
  assert.deepEqual(p.visible([35, 0, 51, 10]), ['b'])
  assert.deepEqual(p.visible([10, 12, 30, 24]), ['birch'])
  const a = p.scene('birch')
  assert.equal(a.document().attachments.length, 9)
  assert.equal(a.document().overlays.length, 10)
  p.scene('b')
  assert.equal(p.scene('birch'), a)
  p.scene('c')
  p.scene('b')
  assert.deepEqual(p.stats(), { buildings: 3, resident: 2, builds: 4, hits: 1, evictions: 2 })
  d.buildings.length = 0
  assert.equal(p.scene('birch').render({ view: 'floor' }), a.render({ view: 'floor' }))
  p.clear()
  assert.equal(p.stats().resident, 0)
})
test('nonrectangular regions contain full polygons, including separate pieces', () => {
  const b = block('a', 'rectangle', { floors: 1 })
  const w = b.wings[0]
  w.footprint = [
    [0, 0],
    [24, 0],
    [24, 14],
    [18, 14],
    [18, 3],
    [6, 3],
    [6, 14],
    [0, 14],
  ]
  w.model.floors[0].rooms = [{ id: 'one', kind: 'empty' }]
  const d = site([b]),
    id = 'a/w0/floor/f0/room/one'
  d.overlays = [{ type: 'highlight', element: id }]
  const p = createScene(d).project({ view: 'floor' })
  const total = p.polygons(id).reduce((a, p) => a + area(p), 0) / (48 * 48)
  close([total], [area(w.footprint) * 0.86])
  const ws = createWorkspace(d)
  const rejected = ws.transact((s) => {
    s.overlays.push({ type: 'marker', attachment: 'missing' })
  })
  assert.ok(!rejected.valid)
  assert.equal(ws.revision(), 0)
  const q = ws.query()
  assert.ok(q.nearestWall([3, 5, 1]).distance > 1)
})
test('a U plate can allocate a disconnected room without covering its courtyard', () => {
  const b = block('a', 'rectangle', { floors: 1 })
  const w = b.wings[0]
  w.footprint = [
    [0, 0],
    [24, 0],
    [24, 14],
    [18, 14],
    [18, 3],
    [6, 3],
    [6, 14],
    [0, 14],
  ]
  w.model.floors[0].rooms = [
    { id: 'one', kind: 'empty' },
    { id: 'two', kind: 'empty' },
  ]
  const d = site([b]),
    id = 'a/w0/floor/f0/room/two'
  d.overlays = [{ type: 'region', element: id }]
  const p = createScene(d).project({ view: 'floor' })
  assert.equal(p.polygons(id).length, 2)
  assert.equal(p.layers.overlay.match(/<polygon/g).length, 2)
  const at = (x) => p.point({ element: 'a/w0', mode: 'local', x, y: 11, z: 1 })
  const pos = at(2).map((a, i) => (a + at(22)[i]) / 2)
  assert.ok(p.polygons(id).every((poly) => !contains(poly, pos)))
})
test('building edits respect linked heights and references under retention', () => {
  const d = residence(),
    mm = createSiteMeshModel(d)
  const before = mm.mesh()
  assert.throws(() => mm.updateFloor('birch', 'w0', 'f0', { height: 2 }), /fixed storey/)
  assert.equal(before, mm.mesh())
  mm.updateFloor('birch', 'w0', 'f0', { height: 3.75 })
  const copy = mm.document()
  assert.equal(wing(copy).model.floors[0].height, 3.75)
  assert.equal(wing(copy).model.floors[0].heightSource, undefined)
  assert.deepEqual(mm.mesh().opaque, createSiteMeshModel(copy).mesh().opaque)
})
test('multiple apartments fit side by side, overlap refused', () => {
  const d = residence(),
    w = wing(d)
  w.cores = []
  w.width = 34
  w.model.floors[0].rooms.push({ id: 'extra', kind: 'empty', apartment: 'b' })
  const extra = key.slice(0, -1) + 'b'
  d.interiors[extra] = structuredClone(d.interiors[key])
  d.placements[extra] = { x: 18, y: 0.04 }
  const s = createScene(d)
  assert.ok(s.openApartment(extra))
  assert.match(s.render({ view: 'floor' }), /apartment\/b\/unit\/l0-s0/)
  d.placements[extra].x = 4
  assert.throws(() => createScene(d), /Overlapping apartments/)
})
test('isolated engine imports retain unit and site identity', async () => {
  const engine = await import('../src/engine/engine.js')
  const d = residence()
  assert.deepEqual(engine.createSpatialIndex(d).objects(), createWorkspace(d).query().objects())
  assert.equal(
    engine.createSiteMeshModel(d).mesh().opaque.length,
    createSiteMeshModel(d).mesh().opaque.length,
  )
  const plan = engine.unitScene(d.interiors[key]).render({ view: 'floor' })
  assert.match(plan, /^<svg/)
})
