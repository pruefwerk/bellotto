// Inputs are scoped to one viewer, including when mounted inside a shadow tree
// or an iframe. Only a focused canvas owns scrolling and movement shortcuts.
export function controls(shell, canvas, callbacks) {
  const doc = canvas.ownerDocument
  const win = doc.defaultView
  const events = new win.AbortController()
  const listen = (target, type, fn, options) =>
    target.addEventListener(type, fn, { ...options, signal: events.signal })
  const pointers = new Map()
  const held = new Set()
  const active = () => !doc.hidden && callbacks.active()
  const focused = () => canvas.getRootNode().activeElement === canvas
  let tap = false
  let frame = null
  let last, started

  function stopWalking() {
    held.clear()
    if (frame !== null) win.cancelAnimationFrame(frame)
    frame = null
  }
  function cancel() {
    stopWalking()
    tap = false
    for (const id of pointers.keys())
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    pointers.clear()
  }
  listen(win, 'blur', cancel)
  listen(doc, 'visibilitychange', cancel)
  listen(canvas, 'blur', cancel)

  const distance = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
  listen(canvas, 'pointerdown', (e) => {
    if (!active() || e.button !== 0 || pointers.size >= 2) return
    canvas.focus({ preventScroll: true })
    if (!active()) return
    canvas.setPointerCapture(e.pointerId)
    tap = !pointers.size
    pointers.set(e.pointerId, e)
  })
  listen(canvas, 'pointermove', (e) => {
    const old = pointers.get(e.pointerId)
    if (!old) return
    if (!active()) return cancel()
    // Keep the down point until the drag exceeds touch jitter. A pinch or a
    // cancelled pointer must never turn into an object pick on release.
    if (tap && distance(e, old) < 5) return
    tap = false
    pointers.set(e.pointerId, e)
    if (pointers.size === 1)
      callbacks.turn((e.clientX - old.clientX) * 0.006, (e.clientY - old.clientY) * 0.006)
    else {
      const [a, b] = pointers.values()
      const other = a === e ? b : a
      const from = distance(old, other),
        to = distance(e, other)
      if (from > 8 && to > 8) callbacks.magnify(to / from)
    }
  })
  listen(canvas, 'pointerup', (e) => {
    const old = pointers.get(e.pointerId)
    if (!old) return
    pointers.delete(e.pointerId)
    if (!tap || distance(e, old) >= 5 || !active()) return
    tap = false
    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left,
      y = e.clientY - rect.top
    if (x >= 0 && y >= 0 && x < rect.width && y < rect.height) callbacks.select(x, y)
  })
  function forget(e) {
    if (pointers.delete(e.pointerId)) tap = false
  }
  listen(canvas, 'pointercancel', forget)
  listen(canvas, 'lostpointercapture', forget)
  listen(
    canvas,
    'wheel',
    (e) => {
      if (!active() || !focused() || e.defaultPrevented || e.metaKey || e.altKey || !e.deltaY)
        return
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1
      const delta = Math.min(350, Math.max(-350, unit * e.deltaY))
      e.preventDefault()
      callbacks.magnify(Math.exp(-0.0015 * delta))
    },
    { passive: false },
  )

  function tick(now) {
    frame = null
    if (!held.size || !focused() || !active() || !callbacks.walking()) return stopWalking()
    // Normalise diagonals, ramp up to a walking pace and discard missed time
    // after a slow frame. The navigation layer sweeps the physical body.
    const dt = Math.max(0, Math.min(50, now - last)) / 1000
    const forward = Number(held.has('w')) - Number(held.has('s'))
    const right = Number(held.has('d')) - Number(held.has('a'))
    const speed = Math.min(1.45, 0.42 + Math.max(0, now - started) * 0.006)
    const step = (speed * dt) / Math.max(1, Math.hypot(forward, right))
    last = now
    if ((forward || right) && step) callbacks.move(forward * step, right * step)
    if (held.size) frame = win.requestAnimationFrame(tick)
  }
  listen(canvas, 'keyup', (e) => {
    if (held.delete(e.key.toLowerCase()) && !held.size) stopWalking()
  })
  listen(shell, 'keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return
    const origin = e.composedPath()[0]
    const key = e.key.toLowerCase()
    // Slotted host controls and native pickers keep all their keys. Let
    // Escape dismiss the viewer's own non-modal details via back().
    if (origin !== canvas) {
      if (
        origin.getRootNode?.() !== shell.shadowRoot ||
        !origin.matches?.('button,[role="dialog"]')
      )
        return
      if (key !== 'escape' && origin.closest('[role="dialog"]')) return
    }
    if (key === 'escape' || key === 'p') {
      e.preventDefault()
      if (e.repeat) return
      cancel()
      if (key === 'escape') callbacks.back()
      else callbacks.togglePlan()
      return
    }
    if (origin !== canvas || !active()) return
    if (/^[wasd]$/.test(key) && callbacks.walking()) {
      e.preventDefault()
      if (e.repeat || held.has(key)) return
      held.add(key)
      if (frame === null) {
        started = win.performance.now()
        // Give even a key tap shorter than one display frame a small step.
        last = started - 16
        tick(started)
      }
      return
    }
    const actions = {
      arrowleft: () => callbacks.turn(0.075, 0),
      arrowright: () => callbacks.turn(-0.075, 0),
      arrowup: () => callbacks.turn(0, 0.06),
      arrowdown: () => callbacks.turn(0, -0.06),
      '+': () => callbacks.magnify(1.12),
      '=': () => callbacks.magnify(1.12),
      '-': () => callbacks.magnify(1 / 1.12),
    }
    if (Object.hasOwn(actions, key)) {
      e.preventDefault()
      actions[key]()
    } else if (['home', 'r', 'pageup', 'pagedown', '[', ']'].includes(key)) {
      e.preventDefault()
      if (e.repeat) return
      cancel()
      if (key === 'home' || key === 'r') callbacks.reset()
      else callbacks.step(key === 'pageup' || key === '[' ? -1 : 1)
    }
  })
  return () => {
    events.abort()
    cancel()
  }
}
