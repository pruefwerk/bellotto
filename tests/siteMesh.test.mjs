import test from 'node:test'
import assert from 'node:assert/strict'
import {
  block,
  site,
  forms,
  roofs,
  createScene,
  createSiteMeshModel,
  meshCamera,
  meshScreenPoint,
  pickSiteMesh,
} from '../src/index.js'
import { rasterSite } from '../src/renderers/siteRaster.js'
import { demo } from '../src/demo.js'
const dimensions = [800, 540]
const near = (a, b, tol = 1e-7) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`)
function assertMesh(m) {
  assert.ok(m.vertexCount > 0 && m.vertexCount <= 600000)
  assert.equal(m.vertexCount, m.opaque.length / 7)
  assert.equal(m.triangleOwners.length, m.vertexCount / 3)
  assert.ok(m.opaque.every(Number.isFinite))
  assert.ok(m.triangleOwners.every((n) => n < m.owners.length))
}
test('all twelve structural forms and ten roofs generate retained bounded site triangle streams', () => {
  for (const form of Object.keys(forms))
    for (const roof of roofs) {
      const model = createSiteMeshModel(site([block('main', form, { roof, rotation: 23.7 })])),
        m = model.mesh()
      assertMesh(m)
      for (const a of [0, 45, 91, 178, 270, 359]) {
        const camera = meshCamera(m, a, ...dimensions)
        assert.ok(
          camera
            .clip([m.bounds[0], m.bounds[1], m.bounds[2]])
            .every((v) => Math.abs(v) <= 0.9000001),
        )
      }
      assert.equal(model.mesh(), m)
      assert.deepEqual(model.stats(), { builds: 1, reuses: 1 })
    }
})
test('site and selected building scopes preserve stable owners and hide unrelated attachments', () => {
  const doc = demo(),
    model = createSiteMeshModel(doc),
    m = model.mesh()
  assertMesh(m)
  assert.ok(m.owners.includes('park'))
  assert.ok(m.owners.includes('west'))
  assert.ok(m.owners.includes('east'))
  const west = model.mesh({ building: 'west' })
  assertMesh(west)
  assert.deepEqual(west.owners, ['west'])
  assert.equal(model.mesh({ building: 'west' }), west)
  const p = model.project(west, meshCamera(west, 30, ...dimensions), ...dimensions, {
    aggregate: 'individual',
  })
  assert.deepEqual(
    p.clusters.flatMap((c) => c.ids),
    ['a'],
  )
  assert.equal(p.point(doc.attachments[1].anchor), null)
  assert.throws(() => model.mesh({ building: 'park' }))
  assert.equal(model.mesh({ building: 'west' }), west)
  assert.throws(() =>
    model.project(createSiteMeshModel(doc).mesh(), meshCamera(m, 0, ...dimensions), ...dimensions),
  )
  assert.throws(() =>
    model.project(west, meshCamera(west, 0, ...dimensions), ...dimensions, { visibility: 'hide' }),
  )
})
test('world-space anchors agree with clip coordinates at arbitrary rotation and framebuffer scales', () => {
  const doc = demo(),
    scene = createScene(doc),
    model = createSiteMeshModel(doc),
    m = model.mesh()
  for (const angle of [0, 19, 90, 137, 281, 359])
    for (const [w, h, fw, fh] of [
      [1200, 700, 721, 421],
      [321, 541, 159, 267],
    ]) {
      const camera = meshCamera(m, angle, fw, fh),
        p = model.project(m, camera, w, h, { aggregate: 'individual' })
      for (const a of doc.attachments) {
        const position = scene.resolve(a.anchor).position,
          expected = meshScreenPoint(m, camera, position, w, h),
          actual = p.point(a.anchor),
          cluster = p.clusters.find((c) => c.ids.includes(a.id))
        near(actual[0], expected[0])
        near(actual[1], expected[1])
        near(cluster.x, expected[0])
        near(cluster.y, expected[1])
        assert.ok(p.layers.items.some((i) => i.svg.includes('pointer-events="visiblePainted"')))
      }
    }
})
test('visible site surface picks agree with depth-reference pixels and foreground occlusion', () => {
  const d = site([
    block('back', 'rectangle', { floors: 1, roof: 'flat' }),
    block('front', 'rectangle', { x: 0, y: 0, floors: 3, roof: 'flat' }),
  ])
  const model = createSiteMeshModel(d),
    m = model.mesh()
  for (const angle of [0, 90, 190, 300]) {
    const frame = rasterSite(m, angle, 640, 400),
      p = meshScreenPoint(m, frame.camera, [12, 7, 9], 640, 400),
      x = Math.floor(p[0]) + 0.5,
      y = Math.floor(p[1]) + 0.5,
      hit = pickSiteMesh(m, frame.camera, 640, 400, x, y)
    assert.equal(hit?.element, 'front')
    near(hit.depth, frame.depth[Math.floor(y) * 640 + Math.floor(x)], 2e-6)
    assert.equal(pickSiteMesh(m, frame.camera, 640, 400, -1, 0), null)
    assert.ok(frame.painted > 1000)
  }
})
test('rotated concave footprint and overlapping wings build finite roof shell; depth coverage is submission-order invariant', () => {
  const b = block('arc', 'rectangle', { rotation: 24, roof: 'gabled', floors: 3 })
  b.wings[0].footprint = [
    [0, 0],
    [24, 0],
    [24, 6],
    [12, 6],
    [12, 14],
    [0, 14],
  ]
  b.wings.push({
    ...block('annex', 'rectangle', { roof: 'gabled', floors: 3 }).wings[0],
    id: 'annex',
    x: 5,
    y: 7,
  })
  const m = createSiteMeshModel(site([b])).mesh()
  assertMesh(m)
  const reversed = new Float32Array(m.opaque.length)
  for (let i = 0; i < reversed.length; i += 21)
    reversed.set(m.opaque.subarray(m.opaque.length - i - 21, m.opaque.length - i), i)
  for (const a of [11, 60, 150]) {
    const p = rasterSite(m, a, 400, 300),
      q = rasterSite({ ...m, opaque: reversed }, a, 400, 300)
    assert.ok(p.painted > 1000)
    let diff = 0
    for (let i = 0; i < p.depth.length; i++)
      diff = Math.max(diff, Math.abs(p.depth[i] - q.depth[i]))
    assert.ok(diff < 1e-6)
  }
})
test('large district mesh stays retained, invalid reference snapshots are refused and CPU resource budgets enforced', () => {
  const d = site(
    Array.from({ length: 400 }, (_, i) =>
      block('b' + i, 'rectangle', {
        x: (i % 20) * 32,
        y: Math.floor(i / 20) * 23,
        floors: 2,
        roof: 'gabled',
      }),
    ),
  )
  const model = createSiteMeshModel(d),
    m = model.mesh()
  assertMesh(m)
  assert.equal(model.mesh(), m)
  const c = meshCamera(m, 33, 800, 540)
  assert.throws(() =>
    model.project(m, c, 800, 540, { overlays: [{ type: 'badge', attachment: 'missing' }] }),
  )
  assert.throws(() => rasterSite(m, 0, 4096, 4096), /budget/)
})
