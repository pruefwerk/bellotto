import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  site,
  block,
  createScene,
  createSiteMeshModel,
  meshCamera,
  meshScreenPoint,
  pickSiteMesh,
  roofs,
} from '../src/index.js'
import { siteStore } from '../src/engine/siteMesh.js'
import { rasterSite } from '../src/renderers/siteRaster.js'
import { createMeshRenderer } from '../src/renderers/meshRenderer.js'
import { demo } from '../src/demo.js'

function district(n = 400) {
  const d = site(
    Array.from({ length: n }, (_, i) =>
      block('b' + i, 'rectangle', {
        x: (i % 20) * 32,
        y: Math.floor(i / 20) * 23,
        floors: 2,
        roof: 'gabled',
      }),
    ),
  )
  d.attachments = d.buildings.flatMap((b) =>
    Array.from({ length: 8 }, (_, j) => ({
      id: b.id + 'a' + j,
      object: b.name + ' / ' + (j + 1),
      anchor: {
        element: b.id + '/w0/roof',
        mode: 'surface',
        u: ((j % 4) + 0.5) / 4,
        v: (Math.floor(j / 4) + 0.5) / 2,
      },
    })),
  )
  d.overlays = d.attachments.map((a) => ({ type: 'badge', attachment: a.id, text: '12' }))
  return d
}
const project = (s, m, angle = 28) =>
  s.project(m, meshCamera(m, angle, 850, 600), 850, 600, { aggregate: 'individual' })
test('400 buildings, 3200 markers, one edit retains 399 geometry arrays and 3192 resolved anchor records', () => {
  const d = district(),
    store = siteStore(d),
    s = store.model,
    before = store.current(),
    m = s.mesh(),
    data = m.opaque.slice(),
    p = project(s, m)
  const patch = { x: 323, rotation: 4 }
  const r = s.updateBuilding('b210', patch),
    next = s.mesh(),
    after = store.current()
  assert.equal(r.revision, 1)
  assert.equal(r.retainedBuildings, 399)
  assert.equal(r.rebuiltBuildings, 1)
  assert.equal(r.changedAttachments.length, 8)
  assert.equal(r.baseChanged, false)
  assert.equal(m.origin, next.origin)
  assert.equal(next.chunks.filter((x, i) => x === m.chunks[i]).length, 400)
  assert.equal(next.chunks.filter((x, i) => x.opaque === m.chunks[i].opaque).length, 400)
  assert.equal(
    d.attachments.filter((a) => after.refs.get(a.id) === before.refs.get(a.id)).length,
    3192,
  )
  assert.equal(after.parts.get('b209'), before.parts.get('b209'))
  assert.equal(after.parts.get('b211'), before.parts.get('b211'))
  assert.deepEqual(m.opaque, data)
  assert.throws(() => project(s, m), /Invalid/)
  assert.equal(p.svg, projectFor(d).svg)
  const reference = structuredClone(d)
  Object.assign(reference.buildings[210], patch)
  const cold = createSiteMeshModel(reference),
    ref = cold.mesh()
  assert.deepEqual(next.opaque, ref.opaque)
  assert.deepEqual(next.triangleOwners, ref.triangleOwners)
  assert.equal(project(s, next).svg, project(cold, ref).svg)
  assert.deepEqual(s.document(), reference)
  function projectFor(doc) {
    const model = createSiteMeshModel(doc)
    return project(model, model.mesh())
  }
})
test('roof topology and wing count edits preserve cold pixels, resolved anchor and projected overlay geometry', () => {
  const d = demo(),
    s = createSiteMeshModel(d),
    init = s.mesh()
  let previous = init
  for (const roof of roofs) {
    const b = d.buildings[0]
    b.wings[0].roof = roof
    const r = s.updateBuilding('west', { wings: b.wings }),
      m = s.mesh()
    assert.equal(r.baseChanged, false)
    const fresh = createSiteMeshModel(d),
      f = fresh.mesh()
    assert.equal(m.chunks.at(-1), previous.chunks.at(-1))
    assert.deepEqual(m.opaque, f.opaque)
    assert.deepEqual(m.triangleOwners, f.triangleOwners)
    assert.deepEqual(m.bounds, f.bounds)
    assert.equal(project(s, m).svg, project(fresh, f).svg)
    assert.deepEqual(rasterSite(m, 32, 280, 210).pixels, rasterSite(f, 32, 280, 210).pixels)
    previous = m
  }
  const more = structuredClone(d.buildings[0].wings)
  more.push({ ...more[0], x: 8, y: 5, id: 'annex' })
  s.updateBuilding('west', { wings: more })
  more[2].x = -1
  assert.equal(s.document().buildings[0].wings[2].x, 8)
  const newMesh = s.mesh(),
    cold = createSiteMeshModel(s.document()).mesh()
  assert.deepEqual(newMesh.opaque, cold.opaque)
})
test('site extent change rebuilds the ground, reanchors site references, preserves features and respects scoped edits', () => {
  const d = demo()
  d.attachments.push({ id: 's', object: 'Site center', anchor: { element: d.id } })
  const s = createSiteMeshModel(d),
    m = s.mesh(),
    east = s.mesh({ building: 'east' }),
    p = project(s, m)
  const r = s.updateBuilding('west', { x: -53.2, rotation: 19.1 }),
    n = s.mesh()
  assert.equal(s.mesh({ building: 'east' }), east)
  assert.equal(n.origin, m.origin)
  assert.equal(r.baseChanged, true)
  assert.deepEqual(r.changedAttachments, ['a', 's'])
  assert.notEqual(m.chunks[0], n.chunks[0])
  assert.equal(n.chunks[1], m.chunks[1])
  assert.equal(n.chunks.at(-1), east.chunks[0])
  assert.notDeepEqual(project(s, n).point({ element: d.id }), p.point({ element: d.id }))
  const camera = meshCamera(n, 28, 850, 600),
    scene = createScene(s.document())
  for (const a of d.attachments)
    assert.deepEqual(
      project(s, n).point(a.anchor),
      meshScreenPoint(n, camera, scene.resolve(a.anchor).position, 850, 600).slice(0, 2),
    )
  const west = s.mesh({ building: 'west' })
  s.updateBuilding('west', { y: 18 })
  assert.notEqual(s.mesh({ building: 'west' }), west)
  assert.throws(() => project(s, west))
  assert.equal(s.mesh().chunks.at(-4), s.mesh({ building: 'west' }).chunks[0])
})
test('invalid edits refuse atomically, including attached rooms, local anchor bounds, regions and linked apartments', () => {
  const d = demo(),
    b = d.buildings[0]
  d.attachments.push({
    id: 'lock',
    object: 'Local',
    anchor: { element: 'west/w0', mode: 'local', x: 23, y: 1, z: 0 },
  })
  d.overlays.push({ type: 'boundary', element: 'west/w1/roof' })
  const s = createSiteMeshModel(d),
    m = s.mesh(),
    p = project(s, m)
  const missing = structuredClone(b.wings)
  missing[0].model.floors.length = 1
  const bad = structuredClone(b.wings)
  bad[0].width = 10
  for (const [id, patch] of [
    ['west', {}],
    ['west', { id: 'new' }],
    ['bad', { x: 0 }],
    ['west', { rotation: NaN }],
    ['west', { wings: [] }],
    ['west', { wings: [b.wings[0]] }],
    ['west', { wings: missing }],
    ['west', { wings: bad }],
    ['west', { wings: [b.wings[0], b.wings[0]] }],
  ]) {
    assert.throws(() => s.updateBuilding(id, patch))
    assert.equal(s.mesh(), m)
    assert.deepEqual(s.document(), d)
    assert.equal(project(s, m).svg, p.svg)
  }
  assert.equal(s.updateBuilding('west', { x: 2 }).revision, 1)
  const linked = JSON.parse(readFileSync('examples/linked.json')),
    v = createSiteMeshModel(linked),
    old = v.mesh()
  assert.throws(() => v.updateBuilding('home', { wings: block('home').wings }), /apartment/)
  assert.equal(v.mesh(), old)
})
test('scoped and whole-site depth picks agree with exhaustive triangle scan after edits', () => {
  const s = createSiteMeshModel(demo())
  s.mesh()
  s.updateBuilding('studio', { y: 25.5, rotation: -17 })
  for (const building of [undefined, 'studio']) {
    const m = s.mesh({ building }),
      ref = { ...m }
    delete ref.chunks
    for (const angle of [15, 94, 253]) {
      const cam = meshCamera(m, angle, 600, 400)
      for (let x = 10; x < 600; x += 55)
        for (let y = 10; y < 400; y += 41)
          assert.deepEqual(
            pickSiteMesh(m, cam, 600, 400, x, y),
            pickSiteMesh(ref, cam, 600, 400, x, y),
          )
    }
  }
})
// A byte-accurate buffer test double. No raster or hardware claim.
function device() {
  const binding = new Map(),
    memory = new Map(),
    calls = { draw: [], ranges: [], copies: [] }
  const gl = new Proxy(
    {
      NO_ERROR: 0,
      MAX_VIEWPORT_DIMS: 1,
      MAX_RENDERBUFFER_SIZE: 2,
      ARRAY_BUFFER: 3,
      COPY_READ_BUFFER: 4,
      getParameter: (n) => (n === 1 ? [4096, 4096] : 4096),
      getExtension: () => null,
      getShaderParameter: () => true,
      getProgramParameter: () => true,
      isContextLost: () => false,
      getError: () => 0,
      createBuffer() {
        const b = {}
        memory.set(b, null)
        return b
      },
      bindBuffer(target, b) {
        binding.set(target, b)
      },
      deleteBuffer(b) {
        assert.ok(memory.delete(b))
      },
      bufferData(target, src) {
        memory.set(
          binding.get(target),
          typeof src === 'number'
            ? new Uint8Array(src)
            : new Uint8Array(src.buffer, src.byteOffset, src.byteLength).slice(),
        )
      },
      bufferSubData(target, offset, p) {
        calls.ranges.push([offset, p.byteLength])
        memory
          .get(binding.get(target))
          .set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), offset)
      },
      copyBufferSubData(read, write, from, to, n) {
        const src = memory.get(binding.get(read)),
          dst = memory.get(binding.get(write))
        assert.notEqual(src, dst)
        calls.copies.push(n)
        dst.set(src.subarray(from, from + n), to)
      },
      drawArrays(_type, _start, count) {
        const bytes = memory.get(binding.get(3))
        assert.equal(bytes.length, count * 28)
        calls.draw.push(bytes.slice())
      },
    },
    {
      get(t, k) {
        return k in t ? t[k] : typeof k === 'string' && k.toUpperCase() === k ? 10 : () => ({})
      },
    },
  )
  const c = new EventTarget()
  c.getContext = () => gl
  return { renderer: createMeshRenderer(c), calls, memory }
}
test('WebGL2 buffer model preserves exact packed bytes with fixed, growing and shrinking edits and skipped revisions', () => {
  const d = district(25),
    s = createSiteMeshModel(d),
    { renderer, calls, memory } = device()
  const draw = () => {
    const m = s.mesh()
    renderer.draw(m)
    assert.deepEqual(calls.draw.at(-1), new Uint8Array(m.opaque.buffer))
  }
  draw()
  draw()
  assert.equal(renderer.stats().meshUploads, 1)
  const before = renderer.stats(),
    r = s.updateBuilding('b11', { x: 353 })
  draw()
  assert.equal(calls.ranges.length, 1)
  assert.equal(calls.copies.length, 0)
  assert.equal(renderer.stats().bytesUploaded - before.bytesUploaded, r.changedBytes)
  for (const roof of ['flat', 'pitched', 'gabled']) {
    const w = d.buildings[11].wings
    w[0].roof = roof
    s.updateBuilding('b11', { wings: w })
    draw()
    assert.equal(memory.size, 2)
  }
  assert.equal(renderer.stats().bufferMigrations, 3)
  assert.ok(renderer.stats().bytesCopied > 0)
  s.updateBuilding('b0', { x: -22 })
  s.updateBuilding('b20', { rotation: 71 })
  draw()
  assert.equal(renderer.stats().meshUploads, 1)
  assert.equal(calls.draw.length, 7)
  renderer.dispose()
  assert.equal(memory.size, 0)
})
