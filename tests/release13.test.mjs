import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as api from '../src/index.js'
import { residence } from '../examples/spatial.mjs'
const solar = () =>
  JSON.parse(readFileSync(new URL('../examples/solar-court.json', import.meta.url)))
const key = 'birch/w0/floor/f0/apartment/a'
function nested() {
  const d = residence()
  d.interiors[key].attachments.push({
    id: 'lab',
    object: 'hall note',
    anchor: { element: 'l0-hall' },
  })
  return d
}
test('P0 roof attachment survives reversed parent registration order at every ancestor', () => {
  const d = solar(),
    mount = 'court/w0/mount/arrayA'
  d.attachments.push({ id: 'tag', object: 'inspection', anchor: { element: mount } })
  const ws = api.createWorkspace(d)
  for (const id of [mount, 'court/w0/roof', 'court/w0', 'court', 'site'])
    assert.deepEqual(ws.scene().inspectRemoval(id).attachments, ['tag'])
  assert.equal(ws.transact((d) => d.buildings.shift()).valid, false)
  assert.equal(ws.revision(), 0)
})
test('P0 linked room, unit and ancestor report exactly the same attachment addresses as queries', () => {
  const ws = api.createWorkspace(nested())
  for (const id of [
    key + '/unit/l0-hall',
    key + '/unit/l0',
    key,
    'birch/w0/floor/f0',
    'birch',
    'site',
  ]) {
    assert.deepEqual(
      ws.scene().inspectRemoval(id).attachments,
      ws
        .query()
        .objects(id)
        .map((a) => a.id),
    )
  }
  const r = ws.transact((d) => {
    delete d.interiors[key]
    delete d.placements[key]
  })
  assert.ok(
    !r.valid && r.changes.some((c) => c.id === key + '/attachment/lab' && c.status === 'orphaned'),
  )
})
test('P0 physical cutaway stacks the selected floor and every lower storey, including basements', () => {
  const d = residence(),
    sc = api.createScene(d)
  const p = sc.project({ view: 'cutaway', floor: 'f1' })
  for (const floor of ['basement', 'floor/f0', 'floor/f1'])
    assert.ok(p.svg.includes('data-element="birch/w0/' + floor + '"'))
  assert.ok(!p.svg.includes('data-element="birch/w0/floor/f2'))
  assert.ok(p.point(d.attachments[0].anchor))
  assert.equal(p.point(d.attachments.at(-1).anchor), null)
  assert.notEqual(p.svg, sc.render({ view: 'apartment', floor: 'f1' }))
})
function transferCase() {
  const d = nested(),
    block = api.block('oak', 'rectangle', { x: 50, rotation: 34 })
  block.wings[0].model.floors[1].rooms[0].apartment = 'vacant'
  d.buildings.push(block)
  d.overlays.push({ type: 'highlight', element: key + '/unit/l0-hall' })
  return { d, to: 'oak/w0/floor/f1/apartment/vacant' }
}
test('P1 stable room, slot and nested reference keys survive relocation, JSON, undo and redo', () => {
  const { d, to } = transferCase(),
    ws = api.createWorkspace(d)
  const local = ['', '/unit/l0-hall', '/attachment/lab']
  const ids = local.map((s) => ws.query().handle(key + s))
  assert.ok(!ws.transfer(key, key).valid)
  assert.ok(!ws.transfer(key, to, { placement: { x: -7, y: -7 } }).valid)
  assert.ok(ws.transfer(key, to, { preview: true }).valid)
  assert.equal(ws.revision(), 0)
  const r = ws.transfer(key, to)
  assert.ok(r.applied, r.error)
  assert.equal(r.changes.find((a) => a.nextId)?.nextId, to + '/attachment/lab')
  const q = api.createSpatialIndex(JSON.parse(JSON.stringify(ws.document())))
  assert.deepEqual(
    ids.map(q.address),
    local.map((s) => to + s),
  )
  assert.equal(q.objects(to).length, 4)
  assert.ok(
    ws
      .scene()
      .render({ wing: 'oak/w0', view: 'floor', floor: 'f1' })
      .includes(to + '/unit/l0-hall'),
  )
  assert.equal(ws.document().overlays.at(-1).element, to + '/unit/l0-hall')
  assert.ok(ws.undo())
  assert.deepEqual(
    ids.map(ws.query().address),
    local.map((s) => key + s),
  )
  assert.ok(ws.redo())
  assert.deepEqual(
    ids.map(ws.query().address),
    local.map((s) => to + s),
  )
  assert.throws(() => ws.transfer(to, key, { expect: 0 }), /Stale/)
})
test('P1 explicit topology routes through entrances and allowed cores, never through a wall or a shaft', () => {
  const { d, to } = transferCase(),
    f = 'birch/w0/floor/f0',
    start = key + '/unit/l0-s0',
    end = start.replace('f0', 'f2')
  const q = api.createSpatialIndex(d)
  const a = 'birch/w0/core/s1',
    b = 'birch/w0/core/e1'
  assert.ok(q.route(start, end, { exclude: [a] }).includes(b))
  assert.equal(q.route(start, end, { exclude: [a, b] }), null)
  const dest = 'oak/w0/floor/f0'
  assert.equal(q.route(start, dest), null)
  d.passages = [{ from: f, to: dest }]
  assert.equal(api.createSpatialIndex(d).route(start, dest).at(-1), dest)
  d.passages[0].to = 'missing'
  assert.throws(() => api.createScene(d))
})
test('P1 real door spans are excluded from wall distance and lintels are retained', () => {
  const d = residence(),
    q = api.createSpatialIndex(d)
  const o = d.interiors[key].levels[0].openings.find((o) => o.kind === 'door' && o.b)
  const xy = o.start.map((x, i) => (x + o.end[i]) / 2)
  assert.ok(q.nearestWall(q.unitToWorld(key, [...xy, 1])).distance > 0.1)
  assert.ok(q.nearestWall(q.unitToWorld(key, [...xy, 2.4])).distance < 1e-6)
})
function prism(x, y, w, d, h) {
  const b = api.block('flat', 'rectangle', { roof: 'flat', floors: 1, x, y })
  Object.assign(b.wings[0], { width: w, depth: d })
  b.wings[0].model.floors[0].height = h
  return api.unionWings(b).map((f) => f.p)
}
test('P2 subtraction and intersection conserve signed volume', () => {
  const a = prism(0, 0, 10, 8, 4),
    b = prism(5, 2, 7, 5, 5)
  for (const [op, vol] of [
    ['subtract', 220],
    ['intersect', 100],
    ['union', 395],
  ]) {
    const r = api.inspectSolid(api.booleanSolid(a, b, op))
    assert.ok(r.closed && Math.abs(r.volume - vol) < 1e-6, JSON.stringify(r))
  }
  assert.deepEqual(api.booleanSolid(a, a, 'subtract'), [])
})
test('P2 ridge cuts have closed reveals, reject conflicting mounts and invalidate retained shells', () => {
  for (const roof of api.roofs) {
    const b = api.block('b', 'rectangle', { roof, rotation: 13 })
    const w = b.wings[0],
      before = api.inspectSolid(api.unionWings(b))
    w.roofCuts = [
      {
        id: 'slot',
        depth: 1,
        polygon: [
          [9, 5],
          [13, 5],
          [13, 9],
          [9, 9],
        ],
      },
    ]
    const fs = api.unionWings(b),
      after = api.inspectSolid(fs)
    assert.ok(
      after.closed && after.volume < before.volume && fs.some((f) => f.tag === 'reveal'),
      roof,
    )
    if (roof === 'flat') assert.ok(Math.abs(before.volume - after.volume - 16) < 1e-5)
    const m = api.createSiteMeshModel(api.site([b]))
    const old = m.mesh().opaque
    m.updateWing('b', 'w0', { roofCuts: [] })
    assert.notDeepEqual(old, m.mesh().opaque)
    w.mounts = [{ id: 'm', kind: 'solar', x: 10, y: 6, width: 1, depth: 1 }]
    assert.throws(() => api.createScene(api.site([b])), /overlap/)
  }
})
test('P2 housing heights shift anchors, rotated clearances and collisions are checked before commit', () => {
  const d = solar(),
    w = d.buildings[0].wings[0],
    m = w.mounts[0]
  const ws = api.createWorkspace(d),
    p = { element: 'court/w0/mount/arrayA' },
    z = ws.scene().resolve(p).position[2]
  assert.ok(!ws.transact((d) => d.buildings[0].wings[0].mounts.push({ ...m, id: 'copy' })).valid)
  assert.ok(
    !ws.transact((d) => {
      d.buildings[0].wings[0].mounts[0].clearance = 1.6
    }).valid,
  )
  const before = api.createSiteMeshModel(d).mesh()
  m.height = 0.7
  assert.ok(Math.abs(api.createScene(d).resolve(p).position[2] - z - 0.7) < 1e-6)
  assert.ok(api.createSiteMeshModel(d).mesh().vertexCount > before.vertexCount)
})
test('P2 custom facade panel clipping and edits invalidate detailed mesh without shell changes', () => {
  const d = solar(),
    w = d.buildings[0].wings[0]
  const one = {
    id: 'door',
    floor: 'f0',
    edge: 2,
    offset: 2,
    sill: 0,
    width: 1.6,
    height: 2.4,
    kind: 'entrance',
    color: '#c82245',
  }
  const m = api.createSiteMeshModel(d),
    before = m.mesh()
  w.facadeOpenings = [one]
  assert.ok(api.createScene(d).render().includes(one.color))
  m.updateWing('court', 'w0', { facadeOpenings: [one] })
  assert.notDeepEqual(before.opaque, m.mesh().opaque)
  assert.deepEqual(m.mesh().opaque, api.createSiteMeshModel(d).mesh().opaque)
  assert.throws(
    () => m.updateWing('court', 'w0', { facadeOpenings: [one, { ...one, id: 'b' }] }),
    /Overlapping/,
  )
})
test('P2 curved basement cut and straight flight use the physical slab model', () => {
  const d = residence(),
    w = d.buildings[0].wings[0]
  w.basementVoids = [[{ id: 'well', polygon: api.arcPoints([4, 3], 1, 0, 360, 0.002) }]]
  w.cores[0].flight = 'straight'
  const ws = api.createWorkspace(d),
    q = ws.query(),
    slab = q.slab('birch/w0/basement')
  assert.ok(Math.abs(slab.grossArea - slab.netArea - Math.PI) < 0.01)
  assert.ok(!q.locate([14, 15, -1]).some((e) => e.kind === 'basement'))
  const svg = ws.scene().render({ view: 'apartment', floor: 'basement' })
  assert.ok(svg.includes('"tread"') && !svg.includes('"turn"'))
})
test('P2 shared corners relocate attached jambs, snap and validate custom fixture parts', () => {
  const u = api.apartment('family'),
    l = u.levels[0],
    r = l.spaces[0]
  const after = api.moveCorner(u, l.id, r.id, 0, [r.polygon[0][0] + 0.001, r.polygon[0][1]], {
    grid: 0.001,
  })
  assert.notDeepEqual(after, u)
  const item = l.spaces.flatMap((s) => s.items ?? [])[0]
  item.parts = [[0, 0, 0, 1, 1, 1, '#a31123']]
  assert.ok(api.unitScene(u).render({ view: 'isometric' }).includes('#a31123'))
  item.parts[0][3] = 2
  assert.throws(() => api.unitScene(u), /Invalid custom/)
})
test('P3 one fixture changes exactly one physical mesh chunk, with full rebuild parity', () => {
  const d = residence(),
    renderer = api.createInteriorMeshModel(d)
  const before = renderer.mesh()
  const item = d.interiors[key].levels[0].spaces.flatMap((r) => r.items ?? [])[0]
  item.width *= 0.95
  renderer.replace(d)
  const after = renderer.mesh(),
    fresh = api.createInteriorMeshModel(d).mesh()
  assert.equal(renderer.stats().rebuilt, 1)
  assert.equal(renderer.stats().retained, before.chunks.length - 1)
  assert.notDeepEqual(before.opaque, after.opaque)
  assert.deepEqual(fresh.opaque, after.opaque)
  assert.deepEqual(fresh.transparent, after.transparent)
  assert.ok(after.chunks.some((c) => c.element === 'birch/w0/core/e1'))
  assert.ok(renderer.mesh({ view: 'exploded' }).vertexCount > after.vertexCount)
  assert.ok(renderer.mesh({ furnished: false }).vertexCount < after.vertexCount)
  assert.throws(() => renderer.replace({ ...d, buildings: [] }))
  assert.deepEqual(renderer.mesh().opaque, after.opaque)
})
test('P3 adaptive viewport evicts compiled scenes and retains focus at low zoom', () => {
  const p = api.createPortfolio(
    api.site(Array.from({ length: 400 }, (_, i) => api.block('b' + i, 'rectangle', { x: i * 30 }))),
    { cacheSize: 3 },
  )
  assert.equal(p.viewport([0, 0, 12000, 35]).filter((x) => x.scene).length, 0)
  const rows = p.viewport([0, 0, 12000, 35], { focus: 'b10' })
  assert.equal(rows[0].id, 'b10')
  assert.equal(rows.filter((x) => x.scene).length, 1)
  for (let i = 0; i < 20; i++)
    assert.equal(
      p.viewport([i * 50, 0, i * 50 + 500, 35], { pixelsPerMetre: 4 }).filter((x) => x.scene)
        .length,
      3,
    )
  assert.equal(p.stats().resident, 3)
  assert.ok(p.stats().evictions > 0)
  assert.throws(() => p.viewport([0, 0, 5, 5], { limit: 5 }))
})
test('P4 explicit migration pins legacy identities without mutating input or guessing versions', () => {
  const old = residence(),
    copy = api.migrateDocument(old)
  assert.equal(copy.interiors[key].identity, key)
  assert.equal(old.interiors[key].identity, undefined)
  assert.deepEqual(api.migrateDocument(copy), copy)
  assert.equal(api.migrateDocument(api.building('school')).version, 2)
  assert.equal(api.migrateDocument(api.apartment()).version, 3)
  assert.throws(() => api.migrateDocument({ version: 4 }))
})
test('P4 all six prior public JS entry points retain their named exports', async () => {
  const names = JSON.parse(readFileSync(new URL('./fixtures/exports-rc12.json', import.meta.url)))
  for (const [file, list] of Object.entries(names)) {
    const entry = await import('@pruefwerk/bellotto' + (file === 'index' ? '' : '/' + file))
    for (const name of list) assert.ok(Object.hasOwn(entry, name), file + '/' + name)
  }
})
function raster(gap = 0) {
  const data = new Uint8ClampedArray(128 * 96 * 4).fill(255)
  for (let x = 4; x <= 122; x++)
    for (let y = 4; y <= 90; y++) {
      if (x === 4 || x === 122 || y === 4 || y === 90 || (x === 60 && (y < 40 || y >= 40 + gap)))
        data.fill(0, (128 * y + x) * 4, (128 * y + x) * 4 + 3)
    }
  return { data, width: 128, height: 96 }
}
test('P5 metric raster trace recovers two rooms and quantifies the area, with adjustable gap repair', () => {
  const opts = { metresPerPixel: api.calibratePlan([1, 4], [101, 4], 10) }
  const result = api.tracePlan(raster(), opts)
  assert.equal(result.document.source, 'inferred')
  assert.equal(result.document.levels[0].spaces.length, 2)
  assert.ok(Math.abs(api.inspect(result.document).area - 98.6) < 1e-6)
  assert.equal(api.tracePlan(raster(8), opts).document.levels[0].spaces.length, 1)
  assert.equal(api.tracePlan(raster(8), { ...opts, gap: 8 }).document.levels[0].spaces.length, 2)
  assert.throws(() => api.calibratePlan([0, 0], [0, 0], 2))
  const empty = raster()
  empty.data.fill(255)
  assert.throws(() => api.tracePlan(empty, opts), /No usable/)
  assert.throws(() => api.tracePlan(empty, { metresPerPixel: 0 }))
})
test('P5 DXF circular contours, linked arc chains and vertex bulges require an explicit chord error', () => {
  const wrap = (s) => [0, 'SECTION', 2, 'ENTITIES', 0, ...s, 0, 'ENDSEC', 0, 'EOF'].join('\n')
  for (const [entity, area] of [
    [['CIRCLE', 10, 0, 20, 0, 40, 5], 25 * Math.PI],
    [
      ['ARC', 10, 0, 20, 0, 40, 5, 50, 0, 51, 180, 0, 'LINE', 10, -5, 20, 0, 11, 5, 21, 0],
      12.5 * Math.PI,
    ],
    [
      ['LWPOLYLINE', 70, 1, 90, 3, 10, 0, 20, 0, 42, 1, 10, 10, 20, 0, 10, 5, 20, 5],
      25 + 12.5 * Math.PI,
    ],
  ]) {
    assert.throws(() => api.readDXF(wrap(entity), { scale: 1 }))
    const u = api.readDXF(wrap(entity), { scale: 1, curveError: 0.002 })
    assert.ok(Math.abs(api.inspect(u).area - area) < 0.05)
    assert.deepEqual(
      api.readDXF(api.writeDXF(u)).levels[0].spaces[0].polygon,
      u.levels[0].spaces[0].polygon,
    )
  }
})
test('P1 upper maisonette references are discoverable from both logical and physical parents', () => {
  const d = JSON.parse(readFileSync(new URL('../examples/linked.json', import.meta.url)))
  const [id] = Object.keys(d.interiors)
  d.interiors[id].attachments.push({
    id: 'memo',
    object: 'Upper hall',
    anchor: { element: 'l1-hall' },
  })
  const ws = api.createWorkspace(d)
  for (const target of [id, 'home/w0/floor/f1']) {
    assert.ok(
      ws
        .query()
        .objects(target)
        .some((r) => r.id === id + '/attachment/memo'),
    )
    assert.ok(
      ws
        .scene()
        .inspectRemoval(target)
        .attachments.includes(id + '/attachment/memo'),
    )
  }
})
test('P2 physical roof holes refuse local and surface anchors while semantic anchors remain supported', () => {
  const d = api.site([api.block('b')]),
    w = d.buildings[0].wings[0]
  w.roofCuts = [
    {
      id: 'slot',
      depth: 1,
      polygon: [
        [9, 5],
        [13, 5],
        [13, 9],
        [9, 9],
      ],
    },
  ]
  const sc = api.createScene(d),
    element = 'b/w0/roof'
  assert.throws(() => sc.resolve({ element, mode: 'surface', u: 0.5, v: 0.5 }), /roof cut/)
  assert.throws(() => sc.resolve({ element, mode: 'local', x: 12, y: 7, z: 0 }), /roof cut/)
  const [x, y] = sc.resolve({ element }).position
  assert.ok(x < 9 || x > 13 || y < 5 || y > 9)
})
