import test from 'node:test'
import assert from 'node:assert/strict'
import { controls } from '../src/tour/tourControls.js'

function viewer() {
  const calls = []
  const frames = new Map()
  const capture = new Set()
  let id = 0,
    active = true
  const win = Object.assign(new EventTarget(), {
    AbortController,
    performance: { now: () => 1 },
    requestAnimationFrame(fn) {
      frames.set(++id, fn)
      return id
    },
    cancelAnimationFrame(n) {
      frames.delete(n)
    },
  })
  const doc = Object.assign(new EventTarget(), { defaultView: win })
  const shell = Object.assign(new EventTarget(), { shadowRoot: doc })
  const canvas = Object.assign(new EventTarget(), {
    ownerDocument: doc,
    getRootNode: () => doc,
    focus() {
      doc.activeElement = canvas
    },
    getBoundingClientRect: () => ({ left: 20, top: 15, width: 300, height: 150 }),
    setPointerCapture: (n) => capture.add(n),
    hasPointerCapture: (n) => capture.has(n),
    releasePointerCapture: (n) => capture.delete(n),
  })
  const watch =
    (name) =>
    (...args) =>
      calls.push([name, ...args])
  const destroy = controls(shell, canvas, {
    turn: watch('turn'),
    magnify: watch('zoom'),
    select: watch('select'),
    move: watch('move'),
    back: watch('back'),
    step: watch('step'),
    reset: watch('reset'),
    togglePlan: watch('plan'),
    walking: () => true,
    active: () => active,
  })
  return {
    calls,
    frames,
    canvas,
    destroy,
    capture,
    suspend() {
      active = false
    },
    tick(t) {
      for (const [n, fn] of [...frames]) {
        frames.delete(n)
        fn(t)
      }
    },
    key(key, target = canvas, opts = {}) {
      return shell.dispatchEvent(
        Object.assign(new Event('keydown', { cancelable: true }), {
          composedPath: () => [target, shell],
          key,
          ...opts,
        }),
      )
    },
    pointer(type, pointerId, clientX, clientY = 30) {
      canvas.dispatchEvent(
        Object.assign(new Event('pointer' + type), { pointerId, clientX, clientY, button: 0 }),
      )
    },
    wheel() {
      return canvas.dispatchEvent(
        Object.assign(new Event('wheel', { cancelable: true }), { deltaY: -100 }),
      )
    },
  }
}

test('A tap picks local CSS coordinates. Drag, pinch and cancellation never pick.', () => {
  const { pointer, calls, destroy, wheel, capture } = viewer()
  assert(wheel())
  pointer('down', 1, 22)
  pointer('up', 1, 22)
  pointer('down', 2, 45)
  pointer('move', 2, 65)
  pointer('up', 2, 65)
  pointer('down', 3, 50)
  pointer('down', 4, 80)
  pointer('move', 4, 110)
  pointer('up', 4, 110)
  pointer('up', 3, 50)
  pointer('down', 5, 33)
  pointer('cancel', 5, 33)
  pointer('up', 5, 33)
  assert.deepEqual(calls, [
    ['select', 2, 15],
    ['turn', 0.12, 0],
    ['zoom', 2],
  ])
  assert(!wheel())
  pointer('down', 6, 25)
  destroy()
  assert(!capture.has(6))
  assert(wheel())
})

test('Held keys remain local to the active viewer and never replay elapsed suspension time', () => {
  const a = viewer(),
    b = viewer()
  a.canvas.focus()
  b.canvas.focus()
  assert(a.key('w', a.canvas, { ctrlKey: true }))
  assert(a.key('w', {}))
  assert.equal(a.calls.length, 0)
  a.key('w')
  a.key('d')
  a.tick(1001)
  const [, f, r] = a.calls.at(-1)
  assert(f > 0 && f === r && Math.hypot(f, r) <= 0.073)
  assert.equal(b.calls.length, 0)
  a.suspend()
  a.tick(2001)
  assert.equal(a.frames.size, 0)
  b.key('[')
  b.key('PageDown')
  const closeButton = {
    getRootNode: () => b.canvas.getRootNode(),
    matches: () => true,
    closest: () => true,
  }
  assert(b.key('p', closeButton))
  assert(b.key('Escape', { ...closeButton, getRootNode: () => ({}) }))
  b.key('Escape', closeButton)
  b.key('Home')
  b.key('p')
  assert.deepEqual(b.calls, [['step', -1], ['step', 1], ['back'], ['reset'], ['plan']])
  b.key('w')
  b.canvas.dispatchEvent(new Event('blur'))
  assert.equal(b.frames.size, 0)
  b.key('w')
  b.destroy()
  assert.equal(b.frames.size, 0)
  assert(b.key('w'))
  a.destroy()
})
