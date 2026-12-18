import test from 'node:test'
import assert from 'node:assert/strict'
import { gpuBackdrop } from '../src/renderers/gpu.js'

// Deliberate lifecycle test double, not GPU rendering evidence.
function fixture({ unavailable = false, software = false, drawError = false } = {}) {
  const calls = { uploads: 0, draws: 0, deleted: 0, lost: 0, revoked: 0 },
    images = [],
    states = []
  const gl = new Proxy(
    {
      NO_ERROR: 0,
      MAX_TEXTURE_SIZE: 1,
      MAX_VIEWPORT_DIMS: 2,
      UNMASKED_RENDERER_WEBGL: 3,
      getExtension(name) {
        return name === 'WEBGL_debug_renderer_info'
          ? { UNMASKED_RENDERER_WEBGL: 3 }
          : name === 'WEBGL_lose_context'
            ? {
                loseContext() {
                  calls.lost++
                },
              }
            : null
      },
      getParameter(n) {
        return n === 1 ? 2048 : n === 2 ? [2048, 2048] : software ? 'SwiftShader' : 'Test GPU'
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
      texImage2D() {
        calls.uploads++
      },
      drawArrays() {
        calls.draws++
      },
      getError() {
        return drawError ? 1285 : 0
      },
      isContextLost() {
        return false
      },
      deleteTexture() {
        calls.deleted++
      },
      deleteBuffer() {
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
  class Node extends EventTarget {
    attrs = new Map()
    children = []
    style = {}
    parent = null
    setAttribute(k, v) {
      this.attrs.set(k, v)
    }
    removeAttribute(k) {
      this.attrs.delete(k)
    }
    getAttribute(k) {
      return this.attrs.get(k)
    }
    append(n) {
      this.children.push(n)
      n.parent = this
    }
    insertBefore(n, b) {
      this.children.splice(this.children.indexOf(b), 0, n)
      n.parent = this
    }
    remove() {
      if (this.parent) this.parent.children = this.parent.children.filter((n) => n !== this)
    }
    contains(n) {
      return this === n || this.children.includes(n)
    }
    getContext() {
      return unavailable ? null : gl
    }
    getScreenCTM() {
      return { a: this.zoom ?? 0.5, b: 0, c: 0, d: this.zoom ?? 0.5 }
    }
  }
  const svg = new Node(),
    base = new Node()
  svg.append(base)
  const doc = {
    createElement: () => new Node(),
    createElementNS: () => new Node(),
    activeElement: null,
    defaultView: {
      devicePixelRatio: 1,
      URL: { createObjectURL: () => 'blob:test', revokeObjectURL: () => calls.revoked++ },
      Blob,
      Image: class {
        constructor() {
          images.push(this)
        }
      },
      queueMicrotask,
    },
  }
  svg.ownerDocument = doc
  const p = { w: 800, h: 600, layers: { head: '<svg width="800" height="600">', base: '<rect/>' } }
  const start = (o) => gpuBackdrop(svg, base, p, o, (s) => states.push(s))
  return { svg, base, doc, images, states, start, calls }
}
test('GPU capability refusal preserves native vector layer', () => {
  for (const input of [{ unavailable: true }, { software: true }]) {
    const f = fixture(input)
    f.start({})
    assert.equal(f.states.at(-1).state, 'fallback')
    assert.notEqual(f.base.getAttribute('opacity'), '0')
    assert.equal(f.svg.children.length, 1)
  }
})
test('GPU lifecycle, upload reuse, vector detail and context loss using a GL test double', () => {
  const f = fixture(),
    g = f.start({ maxTexture: 1024 })
  assert.equal(f.states.at(-1).state, 'loading')
  assert.notEqual(f.base.getAttribute('opacity'), '0')
  f.images[0].onload()
  assert.equal(f.states.at(-1).display, 'raster')
  assert.equal(f.calls.uploads, 1)
  assert.equal(f.calls.draws, 1)
  g.refresh()
  g.refresh()
  assert.equal(f.calls.uploads, 1)
  f.svg.zoom = 3
  g.refresh()
  assert.equal(f.states.at(-1).display, 'vector')
  assert.notEqual(f.base.getAttribute('opacity'), '0')
  f.svg.zoom = 0.5
  g.refresh()
  g.suspend(true)
  assert.equal(f.states.at(-1).display, 'vector')
  g.suspend(false)
  assert.equal(f.states.at(-1).display, 'raster')
  const canvas = f.svg.children[0].children[0]
  canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
  assert.equal(f.states.at(-1).state, 'fallback')
  assert.equal(f.svg.children.length, 1)
  assert.equal(f.calls.deleted, 3)
  assert.equal(f.calls.revoked, 1)
  g.destroy()
  assert.equal(f.calls.deleted, 3)
})
test('GPU upload failure and canceled asynchronous upload preserve vectors', () => {
  const a = fixture({ drawError: true })
  a.start({})
  a.images[0].onload()
  assert.equal(a.states.at(-1).state, 'fallback')
  assert.equal(a.svg.children.length, 1)
  const b = fixture(),
    g = b.start({}),
    callback = b.images[0].onload
  g.destroy()
  callback()
  assert.equal(b.calls.uploads, 0)
  assert.equal(b.calls.revoked, 1)
  assert.equal(b.svg.children.length, 1)
})
