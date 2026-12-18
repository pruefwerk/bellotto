import { projectionSlot } from '../engine/projection.js'
import { markerBinding } from '../annotations/markerChannel.js'
import { createRetainedRenderer } from './retained.js'
export function createViewer(host, scene, initial = {}) {
  const events = new AbortController(),
    signal = events.signal
  const on = (name, fn) => host.addEventListener(name, fn, { signal })
  const emit = (type, detail) => host.dispatchEvent(new CustomEvent(type, { detail }))
  const { markerChannel, ...config } = initial
  let binding
  function alive() {
    if (signal.aborted) throw Error('Viewer disposed')
  }
  let options = { zoom: 1, ...config },
    selection = new Set(),
    projection,
    drag,
    center
  if (markerChannel) options[projectionSlot] = {}
  const renderer = createRetainedRenderer(host, config)
  let structural = [],
    structuralIds = new Set(),
    overlayElements = [],
    lastSelection,
    queued,
    frame = null,
    markerState
  const win = host.ownerDocument?.defaultView
  function cancelQueued() {
    if (frame !== null) win.cancelAnimationFrame(frame)
    frame = null
    queued = undefined
  }
  function queueOverlays(overlays) {
    alive()
    if (!win?.requestAnimationFrame) {
      update({ overlays })
      return
    }
    queued = structuredClone(overlays)
    if (frame === null)
      frame = win.requestAnimationFrame(() => {
        const next = queued
        frame = null
        queued = undefined
        try {
          update({ overlays: next })
        } catch (e) {
          emit('render.error', { message: e.message })
        }
      })
  }
  function redraw() {
    const candidate = scene.project({ ...options, selected: [...selection][0] })
    const active = host.ownerDocument?.activeElement
    const focus = active?.dataset?.element
    const result = renderer.commit(candidate)
    projection = candidate
    const svg = host.firstElementChild
    const { w, h } = projection,
      z = options.zoom,
      [cx, cy] = center ?? [w / 2, h / 2]
    const box = [cx - w / z / 2, cy - h / z / 2, w / z, h / z].join(' ')
    if (svg.getAttribute?.('viewBox') !== box) {
      svg.setAttribute('viewBox', box)
      renderer.refreshGraphics()
    }
    const seen = new Set()
    if (result.baseChanged) {
      structural = []
      structuralIds = new Set()
    }
    const base = svg.querySelector?.('[data-render-layer="architecture"]') ?? host
    const nodes = result.baseChanged ? base.querySelectorAll('[data-element]') : []
    for (const g of nodes) {
      if (seen.has(g.dataset.element)) {
        g.setAttribute('aria-hidden', 'true')
        continue
      }
      seen.add(g.dataset.element)
      g.setAttribute('tabindex', '0')
      g.setAttribute('role', 'button')
      g.setAttribute('aria-label', g.dataset.element)
      structural.push(g)
      structuralIds.add(g.dataset.element)
    }
    if (result.baseChanged || result.overlaysChanged) {
      const overlay = svg.querySelector?.('[data-render-layer="overlays"]'),
        ids = new Set(structuralIds)
      overlayElements = []
      for (const g of overlay?.querySelectorAll('[data-element]') ?? []) {
        if (ids.has(g.dataset.element)) {
          g.setAttribute('aria-hidden', 'true')
          g.removeAttribute('tabindex')
          continue
        }
        ids.add(g.dataset.element)
        g.removeAttribute('aria-hidden')
        g.setAttribute('tabindex', '0')
        g.setAttribute('role', 'button')
        g.setAttribute('aria-label', g.dataset.element)
        overlayElements.push(g)
      }
      for (const g of overlayElements)
        g.setAttribute('aria-pressed', String(selection.has(g.dataset.element)))
    }
    const selectionKey = JSON.stringify([...selection])
    if (result.baseChanged || lastSelection !== selectionKey) {
      for (const g of [...structural, ...overlayElements]) {
        const pressed = String(selection.has(g.dataset.element))
        if (g.getAttribute('aria-pressed') !== pressed) g.setAttribute('aria-pressed', pressed)
      }
      lastSelection = selectionKey
    }
    if (
      (result.baseChanged || result.overlaysChanged) &&
      focus &&
      host.ownerDocument?.activeElement !== active
    )
      [...structural, ...overlayElements]
        .find((g) => g.dataset.element === focus)
        ?.focus({ preventScroll: true })
    for (const g of host.querySelectorAll('[data-attachments]')) {
      const pressed = String(g.dataset.attachments.split(' ').some((id) => selection.has(id)))
      if (g.getAttribute('aria-pressed') !== pressed) g.setAttribute('aria-pressed', pressed)
    }
  }
  const target = (e) => e.target.closest?.('[data-attachments],[data-element]')
  function activate(e) {
    if (drag?.moved) {
      drag = null
      return
    }
    const node = target(e)
    if (!node) return
    const { attachments, element } = node.dataset,
      ids = attachments ? attachments.split(' ') : [element]
    if (!(e.ctrlKey || e.metaKey || e.shiftKey)) selection.clear()
    for (const k of ids)
      if (selection.has(k)) selection.delete(k)
      else selection.add(k)
    const key = e.type === 'keydown'
    redraw()
    if (key)
      Array.from(host.querySelectorAll('[data-element],[data-attachments]'))
        .find((g) =>
          attachments ? g.dataset.attachments === attachments : g.dataset.element === element,
        )
        ?.focus()
    emit(attachments ? 'attachment.select' : 'element.select', { ids, selection: [...selection] })
    if (element) emit('anchor.pick', { element, mode: 'semantic' })
  }
  on('click', activate)
  on('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      activate(e)
    }
  })
  on('pointerover', (e) => {
    const t = target(e)
    if (t) emit('scene.hover', { ...t.dataset })
  })
  on('pointerdown', (e) => {
    drag = null
    const id = target(e)?.dataset.attachments
    if (id && !id.includes(' ')) drag = { id, x: e.clientX, y: e.clientY }
  })
  on('pointermove', (e) => {
    if (!drag || !e.buttons) return
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) {
      drag.moved = true
      emit('placement.preview', { id: drag.id, element: target(e)?.dataset.element })
    }
  })
  on('pointerup', (e) => {
    const element = (
      host.ownerDocument?.elementFromPoint?.(e.clientX, e.clientY)?.closest('[data-element]') ??
      target(e)
    )?.dataset.element
    if (drag?.moved && element)
      emit('placement.propose', { id: drag.id, anchor: { element, mode: 'semantic' } })
    else if (!drag?.moved) drag = null
  })
  on('pointercancel', () => {
    drag = null
  })
  function update(patch, internal = false) {
    const replace = !internal && Object.hasOwn(patch, 'overlays')
    const prepared = replace && binding?.prepare(patch.overlays)
    if (prepared) patch = { ...patch, overlays: prepared.items }
    if (replace) cancelQueued()
    const prior = options,
      oldCenter = center
    if (
      (patch.view !== undefined && patch.view !== options.view) ||
      (patch.wing !== undefined && patch.wing !== options.wing) ||
      (patch.floor !== undefined && patch.floor !== options.floor)
    )
      center = null
    options = { ...options, ...patch }
    try {
      redraw()
      if (prepared) prepared.commit()
    } catch (e) {
      options = prior
      center = oldCenter
      throw e
    }
  }
  // Fixed markers have stable bounds. With no label placement or aggregation
  // dependency, a presentation patch needs only its changed overlay fragments.
  function patchMarkers(patches) {
    if (!Array.isArray(patches)) throw new Error('Expected marker patches')
    if (!patches.length) return
    if (!binding) cancelQueued()
    if (!markerState || markerState.source !== options.overlays) {
      const items = structuredClone(options.overlays ?? scene.document().overlays),
        index = new Map()
      let independent = true
      items.forEach((item, i) => {
        if (['label', 'callout'].includes(item.type)) independent = false
        if (item.attachment === undefined) return
        if (index.has(item.attachment)) {
          index.set(item.attachment, -1)
          independent = false
        } else index.set(item.attachment, i)
      })
      markerState = { source: options.overlays, items, index, independent }
    }
    const { items, index, independent } = markerState,
      seen = new Set(),
      changes = []
    for (const patch of patches) {
      if (
        !patch ||
        typeof patch !== 'object' ||
        Object.keys(patch).some((k) => !['attachment', 'fill', 'text', 'path'].includes(k))
      )
        throw new Error('Invalid marker patch')
      const i = index.get(patch.attachment)
      if (i === undefined || i < 0 || seen.has(i))
        throw new Error('Unknown, duplicate or ambiguous marker')
      seen.add(i)
      if (Object.hasOwn(patch, 'path') && items[i].type !== 'icon')
        throw new Error('Only icons accept path changes')
      changes.push([i, { ...items[i], ...patch }])
    }
    const sparse =
      options.collision !== 'avoid' &&
      options.aggregate === 'individual' &&
      independent &&
      changes.every(([, item]) => ['marker', 'badge', 'icon'].includes(item.type))
    if (sparse) {
      const candidate = scene.project({
        ...options,
        selected: [...selection][0],
        overlays: changes.map(([, item]) => item),
      })
      if (renderer.patchPresentation(candidate)) {
        for (const [i, item] of changes) items[i] = item
        options = { ...options, overlays: items }
        markerState.source = items
        return
      }
    }
    const next = items.slice()
    for (const [i, item] of changes) next[i] = item
    update({ overlays: next }, true)
    markerState = null
  }
  function focus(id, zoom = 2) {
    const ref = scene.document().attachments.find((a) => a.id === id)?.anchor ?? { element: id }
    const point = projection.point(ref)
    if (!point) return false
    center = point
    selection = new Set([id])
    update({ zoom })
    return true
  }
  function fit(ids = [...selection]) {
    const points = []
    for (const id of ids) {
      const a = scene.document().attachments.find((k) => k.id === id)
      if (a) {
        const p = projection.point(a.anchor)
        if (p) points.push(p)
      } else points.push(...projection.polygon(id))
    }
    if (!points.length) return false
    const xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1])
    const x = Math.min(...xs),
      y = Math.min(...ys),
      w = Math.max(...xs) - x,
      h = Math.max(...ys) - y
    center = [x + w / 2, y + h / 2]
    update({ zoom: Math.min(6, projection.w / (w + 70), projection.h / (h + 70)) })
    return true
  }
  function reveal(id) {
    if (focus(id)) return
    const element = scene.document().attachments.find((a) => a.id === id)?.anchor.element ?? id
    if (scene.document().version === 3) {
      const ids = new Map(scene.elements().map((e) => [e.id, e]))
      let e = ids.get(element)
      while (e && e.kind !== 'level') e = ids.get(e.parent)
      if (e) {
        update({ view: 'floor', floor: e.id })
        focus(id)
      }
      return
    }
    const [building, wing, , floor] = element.split('/')
    update(wing ? { view: 'section', wing: building + '/' + wing, floor } : { view: 'site' })
    focus(id)
  }
  function connect(next, opts) {
    if (!markerChannel) return
    const link = markerBinding(markerChannel, next.document(), (batch, items) => {
      if (batch) patchMarkers(batch)
      else update({ overlays: items }, true)
    })
    const prepared = link.prepare(opts.overlays)
    opts.overlays = prepared.items
    prepared.commit()
    return link
  }
  function setScene(next, patch = {}) {
    alive()
    const prior = scene,
      oldOptions = options,
      oldSelection = selection,
      oldCenter = center
    const candidate = { ...options, ...patch }
    if (markerChannel) {
      candidate[projectionSlot] = {}
      if (!Object.hasOwn(patch, 'overlays')) delete candidate.overlays
    }
    const link = connect(next, candidate)
    scene = next
    options = candidate
    selection = new Set()
    center = null
    try {
      redraw()
    } catch (e) {
      scene = prior
      options = oldOptions
      selection = oldSelection
      center = oldCenter
      throw e
    }
    cancelQueued()
    markerState = null
    binding?.close()
    binding = link
    binding?.start()
  }
  try {
    binding = connect(scene, options)
    redraw()
    binding?.start()
  } catch (error) {
    events.abort()
    binding?.close()
    renderer.destroy()
    throw error
  }
  return {
    update,
    queueOverlays,
    patchMarkers: (batch) => (binding ? binding.publish(batch) : patchMarkers(batch)),
    updateOverlays(overlays) {
      update({ overlays })
    },
    stats: renderer.stats,
    graphics: renderer.graphics,
    setAcceleration: renderer.setAcceleration,
    focus,
    fit,
    reveal,
    reset() {
      selection.clear()
      center = null
      update({ zoom: 1 })
    },
    setScene,
    exportSVG: renderer.exportSVG,
    destroy() {
      binding?.close()
      delete options[projectionSlot]
      cancelQueued()
      events.abort()
      renderer.destroy()
    },
  }
}
