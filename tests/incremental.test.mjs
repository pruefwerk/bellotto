import test from 'node:test'
import assert from 'node:assert/strict'
import { createScene, unitScene, apartment, site, block } from '../src/index.js'
import { demo } from '../src/demo.js'
const changes = (o, n) =>
  o.map((x) => (x.type === 'badge' ? { ...x, text: String(n), fill: '#b84732' } : x))
const split = (p) => {
  assert.equal(p.svg, p.layers.head + p.layers.base + p.layers.overlay + '</svg>')
  assert.equal(p.layers.items.map((x) => x.svg).join(''), p.layers.overlay)
  assert.equal(new Set(p.layers.items.map((x) => x.key)).size, p.layers.items.length)
}
test('site presentation updates reuse structural projection and match cold render', () => {
  const doc = demo(),
    s = createScene(doc),
    p = s.project({ aggregate: 'individual' })
  split(p)
  for (let i = 0; i < 20; i++) {
    const o = {
      aggregate: 'individual',
      overlays: changes(doc.overlays, i),
      selected: i % 2 ? 'a' : 'b',
      zoom: 1 + i / 20,
    }
    const next = s.project(o)
    split(next)
    assert.equal(next.layers.base, p.layers.base)
    assert.equal(next.svg, createScene(doc).project(o).svg)
    assert.deepEqual(next.clusters, createScene(doc).project(o).clusters)
  }
  assert.deepEqual(s.projectionStats(), { builds: 1, reuses: 20 })
  assert.equal(s.project({ overlays: [] }).layers.items.length, 0)
  assert.throws(() => s.project({ overlays: [{ type: 'badge', attachment: 'missing' }] }))
  assert.equal(s.project().svg, createScene(doc).project().svg)
  assert.equal(s.projectionStats().builds, 1)
})
test('site invalidation covers view, style, prefix, transparency, solid and LOD', () => {
  const doc = demo(),
    s = createScene(doc)
  for (const o of [
    {},
    { view: 'plan' },
    { style: 'night' },
    { prefix: 'new' },
    { transparent: true },
    { solid: true },
    { detail: 'overview' },
    { view: 'section', wing: 'north/w0', floor: 'f1' },
    { view: 'floor', wing: 'north/w0', rooms: ['r0-0'], furnished: false },
  ]) {
    assert.equal(s.project(o).svg, createScene(doc).project(o).svg)
  }
  assert.equal(s.projectionStats().builds, 9)
  const large = site(
    Array.from({ length: 61 }, (_, i) => block('b' + i, 'rectangle', { x: i * 30, floors: 1 })),
  )
  const l = createScene(large),
    low = l.project({ zoom: 1 }),
    mid = l.project({ zoom: 1.4 }),
    high = l.project({ zoom: 1.5 })
  assert.equal(low.layers.base, mid.layers.base)
  assert.notEqual(mid.layers.base, high.layers.base)
  assert.deepEqual(l.projectionStats(), { builds: 2, reuses: 1 })
})
test('unit geometry stays invariant under status updates; structural presentation invalidates', () => {
  const doc = apartment('maisonette')
  doc.attachments = [{ id: 'ref', object: 'Reference', anchor: { element: 'l0-hall' } }]
  doc.overlays = [{ type: 'badge', attachment: 'ref', text: '0' }]
  const s = unitScene(doc),
    o = { view: 'isometric', rotation: 34, selected: 'ref' },
    first = s.project(o)
  for (let i = 0; i < 20; i++) {
    const options = { ...o, overlays: changes(doc.overlays, i), zoom: 1 + i / 20 }
    const p = s.project(options)
    split(p)
    assert.equal(p.layers.base, first.layers.base)
    assert.equal(p.svg, unitScene(doc).project(options).svg)
    const m = p.clusters[0]
    assert.deepEqual(p.hit(m.x, m.y), { attachments: ['ref'] })
  }
  assert.deepEqual(s.projectionStats(), { builds: 1, reuses: 20 })
  for (const options of [
    { ...o, visibility: 'hide' },
    { ...o, rotation: 90 },
    { ...o, walls: 'low' },
    { ...o, selected: 'l0-hall' },
    { ...o, route: ['l0-hall'] },
    { ...o, view: 'floor', labels: false },
    { ...o, view: 'floor', floor: 'l1' },
    { ...o, furnished: false },
    { ...o, style: 'blueprint' },
    { ...o, transparent: true },
  ])
    assert.equal(s.project(options).svg, unitScene(doc).project(options).svg)
  assert.equal(s.projectionStats().builds, 11)
})
test('overlay fragment identity supports coincident and duplicate attachments', () => {
  const doc = demo(),
    s = createScene(doc),
    o = { aggregate: 'individual', overlays: [...doc.overlays, ...doc.overlays] }
  split(s.project(o))
  const a = s.project({ aggregate: 'individual' }),
    b = s.project({ aggregate: 'individual', overlays: changes(doc.overlays, 42) })
  const before = new Map(a.layers.items.map((i) => [i.key, i.svg]))
  assert.ok(b.layers.items.some((i) => before.get(i.key) === i.svg))
  assert.ok(b.layers.items.some((i) => before.get(i.key) !== i.svg))
  assert.equal(s.projectionStats().builds, 1)
})
