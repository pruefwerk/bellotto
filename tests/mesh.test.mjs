import test from 'node:test'
import assert from 'node:assert/strict'
import { createUnitMeshModel, meshCamera, sortTranslucent } from '../src/engine/mesh.js'
import { createMeshRenderer } from '../src/renderers/meshRenderer.js'
import { createGeometryPreview } from '../src/viewer/geometryPreview.js'
import { apartment, templates } from '../src/engine/apartment.js'
import { prismSurfaces, fixturePrisms } from '../src/renderers/surfaces.js'
import { area } from '../src/engine/polygon.js'
const options = { balcony: 'corner', rail: 'glass' }
test('all twelve layouts generate finite bounded triangle streams with stable identities across fixed-wall rotations', () => {
  for (const name of Object.keys(templates)) {
    const model = createUnitMeshModel(apartment(name, options)),
      mesh = model.mesh()
    assert.ok(mesh.vertexCount > 0 && mesh.vertexCount <= 600000)
    assert.equal(mesh.vertexCount, (mesh.opaque.length + mesh.transparent.length) / 7)
    assert.equal(mesh.transparent.length / 21, mesh.centers.length / 3)
    for (const n of [...mesh.opaque, ...mesh.transparent]) assert.ok(Number.isFinite(n))
    for (const a of [23, 45, 91, 179, 270, 359, -21, 400])
      assert.equal(model.mesh({ rotation: a }), mesh)
    assert.deepEqual(model.stats(), { builds: 1, reuses: 8 })
    const off = model.mesh({ walls: 'off' })
    assert.notEqual(off, mesh)
    assert.ok(off.vertexCount < mesh.vertexCount)
    const unfurnished = model.mesh({ walls: 'off', furnished: false })
    assert.ok(unfurnished.vertexCount < off.vertexCount)
  }
})
test('canonical primitive outward winding, concave slab area, fixture transforms and automatic wall invalidation', () => {
  const p = [
      [0, 0],
      [4, 0],
      [4, 2],
      [2, 2],
      [2, 4],
      [0, 4],
    ],
    out = []
  prismSurfaces(p, 0, 1, (f, k) => out.push([f, k]), { bottom: true })
  assert.equal(out.length, 8)
  assert.ok(area(out.at(-2)[0]) > 0 && area(out.at(-1)[0]) < 0)
  const d = {
    version: 3,
    id: 'unit',
    source: 'supplied',
    name: 'Concave',
    levels: [
      {
        id: 'floor',
        name: 'Floor',
        z: 0,
        height: 2.8,
        spaces: [{ id: 'room', kind: 'empty', polygon: p, items: [] }],
        openings: [],
      },
    ],
    links: [],
    attachments: [],
    overlays: [],
  }
  const m = createUnitMeshModel(d).mesh({ walls: 'off' })
  let a = 0
  for (let i = 0; i < m.opaque.length; i += 21) {
    const q = [0, 7, 14].map((j) => Array.from(m.opaque.subarray(i + j, i + j + 3)))
    if (q.every((v) => v[2] === 0)) a += area(q)
  }
  assert.equal(a, 12)
  const primitives = []
  fixturePrisms(
    {
      kind: 'plant',
      id: 'p',
      x: 10,
      y: 15,
      z: 0.5,
      width: 0.4,
      depth: 0.4,
      height: 1.1,
      rotation: 90,
    },
    (p, z, h) => primitives.push({ p, z, h }),
  )
  assert.ok(
    primitives.every(
      ({ p, z }) =>
        p.every((q) => Math.abs(q[0] - 10) <= 0.3 && Math.abs(q[1] - 15) <= 0.3) && z >= 0.5,
    ),
  )
  const model = createUnitMeshModel(apartment('family', options)),
    auto = model.mesh({ walls: 'auto', rotation: 1 })
  assert.notEqual(model.mesh({ walls: 'auto', rotation: 181 }), auto)
  const full = model.mesh({ walls: 'full' })
  assert.equal(model.mesh({ walls: 'full', rotation: 137 }), full)
  assert.throws(() => model.mesh({ rotation: NaN }))
  assert.throws(() => model.mesh({ floor: 'no-such-floor' }))
  assert.equal(model.mesh({ walls: 'full' }), full)
})
test('orthographic camera fits bounds, respects aspect and produces increasing near-depth; transparency is back-to-front', () => {
  const mesh = createUnitMeshModel(apartment('family', options)).mesh({ walls: 'full' })
  for (const angle of [0, 30, 90, 135, 210, 270, 359])
    for (const [w, h] of [
      [320, 600],
      [1400, 800],
    ]) {
      const cam = meshCamera(mesh, angle, w, h),
        [x, y, z, X, Y, Z] = mesh.bounds
      for (const a of [x, X])
        for (const b of [y, Y])
          for (const c of [z, Z])
            assert.ok(cam.clip([a, b, c]).every((n) => Math.abs(n) <= 0.9000001))
      const near = cam.clip([0, 0, 1]),
        far = cam.clip([0, 0, 0])
      assert.ok(near[2] < far[2])
      assert.equal(near[0], far[0])
      assert.ok(Math.abs(((near[1] - far[1]) * h) / 2 - (cam.factors[0] * w) / 2) < 1e-8)
      const sorted = sortTranslucent(mesh, cam)
      assert.equal(sorted.length, mesh.transparent.length)
      let prev = -Infinity
      for (let i = 0; i < sorted.length; i += 21) {
        const d = [0, 7, 14].reduce(
          (n, j) => n + cam.project(sorted.subarray(i + j, i + j + 3))[2] / 3,
          0,
        )
        assert.ok(d >= prev - 1e-5)
        prev = d
      }
    }
})
// GL lifecycle test double; no claim of actual rasterization by these tests.
function fakeGL({
  unavailable = false,
  software = false,
  failDraw = false,
  name = 'Test GPU',
} = {}) {
  const calls = { static: 0, dynamic: 0, draws: 0, deleted: 0 },
    lost = []
  const gl = new Proxy(
    {
      NO_ERROR: 0,
      MAX_VIEWPORT_DIMS: 1,
      MAX_RENDERBUFFER_SIZE: 2,
      STATIC_DRAW: 3,
      DYNAMIC_DRAW: 4,
      getExtension(n) {
        return n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 5 } : null
      },
      getParameter(n) {
        return n === 1 ? [4096, 4096] : n === 2 ? 4096 : software ? 'SwiftShader' : name
      },
      getShaderParameter() {
        return true
      },
      getProgramParameter() {
        return true
      },
      getAttribLocation() {
        return 0
      },
      getUniformLocation() {
        return {}
      },
      bufferData(_t, _a, k) {
        calls[k === 3 ? 'static' : 'dynamic']++
      },
      drawArrays() {
        calls.draws++
      },
      getError() {
        return failDraw ? 1285 : 0
      },
      isContextLost() {
        return false
      },
      deleteBuffer() {
        calls.deleted++
      },
      deleteVertexArray() {
        calls.deleted++
      },
      deleteProgram() {
        calls.deleted++
      },
    },
    {
      get(t, k) {
        return k in t ? t[k] : typeof k === 'string' && k.toUpperCase() === k ? 10 : () => ({})
      },
    },
  )
  class Canvas extends EventTarget {
    width = 1
    height = 1
    clientWidth = 1000
    clientHeight = 800
    getContext() {
      return unavailable ? null : gl
    }
  }
  return { canvas: new Canvas(), calls, lost }
}
test('direct geometry retains opaque GPU buffers, bounds framebuffer and releases context-loss resources (GL test double)', () => {
  const f = fakeGL(),
    gpu = createMeshRenderer(f.canvas, { maxPixels: 100_000 }, (s) => f.lost.push(s)),
    model = createUnitMeshModel(apartment('family', options)),
    mesh = model.mesh()
  gpu.draw(mesh, { rotation: 0, dpr: 3 })
  gpu.draw(mesh, { rotation: 30, dpr: 3 })
  gpu.draw(mesh, { rotation: 30, dpr: 3 })
  assert.equal(f.calls.static, 1)
  assert.equal(f.calls.dynamic, 2)
  assert.equal(gpu.stats().draws, 3)
  assert.ok(gpu.stats().pixels <= 100_000)
  gpu.draw(model.mesh({ walls: 'off' }), { rotation: 30 })
  assert.equal(f.calls.static, 2)
  f.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
  assert.deepEqual(f.lost, ['WebGL context lost'])
  assert.equal(f.calls.deleted, 4)
  assert.throws(() => gpu.draw(mesh))
  gpu.dispose()
  assert.equal(f.calls.deleted, 4)
})
test('GPU refusal and invalid resource limits are explicit (GL test double)', () => {
  for (const cfg of [{ unavailable: true }, { software: true }])
    assert.throws(() => createMeshRenderer(fakeGL(cfg).canvas))
  assert.throws(() => createMeshRenderer(fakeGL().canvas, { maxPixels: 0 }))
  const gpu = createMeshRenderer(fakeGL({ failDraw: true }).canvas)
  assert.throws(() => gpu.draw(createUnitMeshModel(apartment()).mesh()), /draw failed/)
  gpu.dispose()
})

test('automatic geometry rejects ambiguous renderer names even with debug info', () => {
  for (const name of [
    'Apple GPU',
    'unknown',
    'WebKit WebGL',
    'ANGLE (Apple, Apple GPU, Metal)',
    '',
    null,
  ]) {
    assert.throws(
      () => createMeshRenderer(fakeGL({ name }).canvas, { automatic: true }),
      /identify/,
    )
  }
  for (const name of [
    'SwiftShader',
    'llvmpipe',
    'ANGLE (NVIDIA, GeForce RTX 4070, Software)',
    'Microsoft Basic Render Driver',
  ]) {
    assert.throws(
      () => createMeshRenderer(fakeGL({ name }).canvas, { automatic: true, allowSoftware: true }),
      /software/,
    )
  }
  for (const name of [
    'ANGLE (Apple, Apple M3 Max, Metal)',
    'NVIDIA GeForce RTX 4080',
    'AMD Radeon RX 7700',
    'Intel UHD Graphics 630',
  ]) {
    const r = createMeshRenderer(fakeGL({ name }).canvas, { automatic: true })
    assert.equal(r.stats().software, false)
    r.dispose()
  }
})
