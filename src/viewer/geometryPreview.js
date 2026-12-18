import { resolveDrawing } from '../styles/drawing.js'
import { markerBinding } from '../annotations/markerChannel.js'
import { createRetainedRenderer } from './retained.js'
import { unitStore } from '../engine/mesh.js'
import { unitData } from '../renderers/unitParts.js'
import { createMeshRenderer } from '../renderers/meshRenderer.js'
import { meshScreenPoint, pickSiteMesh } from '../engine/siteMesh.js'
import { rasterSite } from '../renderers/siteRaster.js'
import { overlays } from '../annotations/overlays.js'
import { check, styles } from '../engine/geometry.js'

// The native illustration and the depth backends share one validated unit.
// All public point and hit coordinates are CSS pixels inside the host.
export function createGeometryPreview(host, input, settings = {}) {
  const doc = host.ownerDocument,
    win = doc.defaultView,
    store = unitStore(input),
    model = store.model
  const initial = settings.initialBackend ?? 'svg',
    priorStyle = host.style.position
  check(['cpu', 'gpu', 'svg', 'auto'].includes(initial), 'Unknown preview backend')
  let vectorHost,
    gpu,
    canvas,
    layer,
    mesh,
    camera,
    projection,
    observer,
    lastStats,
    lastEdit,
    selected
  let destroyed = false,
    requested = 'svg',
    state = 'idle',
    reason,
    draws = 0
  let options = {
    style: 'siteframe',
    view: 'isometric',
    walls: 'low',
    furnished: true,
    rotation: 0,
  }
  const alive = () => check(!destroyed, 'Preview disposed')
  const size = () => [Math.max(1, host.clientWidth), Math.max(1, host.clientHeight)]
  const info = () => unitData(store.scene())
  let presentation
  const binding =
    settings.markerChannel &&
    markerBinding(settings.markerChannel, info().state.doc, (batch, items) => {
      if (batch) {
        const patches = new Map(batch.map((p) => [p.attachment, p]))
        presentation = presentation.map((o) =>
          patches.has(o.attachment) ? { ...o, ...patches.get(o.attachment) } : o,
        )
      } else presentation = items
      if (nativeMode()) native()
      else graphicsLayer()
    })
  if (binding) {
    const first = binding.prepare()
    presentation = first.items
    first.commit()
  }
  const floor = () => options.floor ?? info().state.doc.levels[0].id
  const nativeMode = () => requested === 'svg' || state === 'fallback'
  if (win?.getComputedStyle(host).position === 'static') host.style.position = 'relative'
  function vector(scene = store.scene(), id = selected) {
    return scene.project({ ...options, overlays: presentation, selected: id })
  }
  function native(prepared) {
    projection = prepared ?? vector()
    vectorHost ??= createRetainedRenderer(host, { retainMarkerTransforms: true })
    vectorHost.commit(projection)
    if (requested === 'svg') state = 'ready'
    const svg = host.firstElementChild
    if (svg) svg.style.cssText = 'display:block;width:100%;height:100%'
  }
  function release() {
    store.deactivate()
    vectorHost?.destroy()
    vectorHost = null
    if (gpu) {
      lastStats = gpu.stats()
      gpu.dispose()
      gpu = null
    }
    canvas?.remove()
    layer?.remove()
    canvas = layer = mesh = camera = projection = null
  }
  function fallback(message) {
    release()
    state = 'fallback'
    reason = message
    native()
  }
  function graphicsLayer() {
    const {
        state: { doc },
        get,
        refs,
        shape,
      } = info(),
      [w, h] = size()
    const local = (e, q) =>
      e.level && e.level.id !== floor()
        ? null
        : meshScreenPoint(mesh, camera, [q[0], q[1], q[2] - (e.level?.z ?? 0)], w, h).slice(0, 2)
    const polygon = (e) => {
      if (e.level && e.level.id !== floor()) return []
      const z = (e.level?.z ?? 0) + (e.kind === 'fixture' ? e.data.z + e.data.height : 0)
      return shape(e).map((q) => local(e, [...q, z]))
    }
    const marks = overlays(
      { doc, get },
      refs,
      { w, h, point: local, polygon },
      { visibility: 'always', selected, overlays: presentation },
    )
    const e = selected && get(selected)
    let focus = ''
    if (e && (e.kind === 'room' || (e.kind === 'fixture' && options.furnished))) {
      const p = polygon(e)
      if (p.length)
        focus =
          '<polygon points="' +
          p.join(' ') +
          '" fill="#1763d9" fill-opacity=".09" stroke="#1763d9" stroke-width="2.5"/>'
    }
    layer.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '" role="group" aria-label="Apartment annotations">' +
      focus +
      marks.svg +
      '</svg>'
    projection = {
      w,
      h,
      point: (a) => local(get(a.element), store.scene().resolve(a).position),
      hit(x, y) {
        for (let i = marks.hits.length - 1; i >= 0; i--) {
          const m = marks.hits[i]
          if (
            m.box
              ? x >= m.box[0] && y >= m.box[1] && x <= m.box[2] && y <= m.box[3]
              : Math.hypot(m.x - x, m.y - y) <= m.radius
          )
            return { attachments: [...m.ids] }
        }
        const picked = pickSiteMesh(mesh, camera, w, h, x, y)
        return picked ? { element: picked.element } : null
      },
    }
  }
  function show() {
    if (nativeMode()) {
      native()
      return
    }
    try {
      mesh = model.mesh(options)
      if (!canvas) {
        canvas = doc.createElement('canvas')
        canvas.style.cssText = 'display:block;width:100%;height:100%'
        canvas.setAttribute('role', 'img')
        canvas.setAttribute('aria-label', 'Apartment geometry')
        layer = doc.createElement('div')
        layer.style.cssText = 'position:absolute;inset:0;pointer-events:none'
        host.replaceChildren(canvas, layer)
        if (requested === 'gpu' || requested === 'auto')
          gpu = createMeshRenderer(
            canvas,
            requested === 'auto' ? { ...settings, automatic: true } : settings,
            (message) => {
              if (!destroyed) fallback(message)
            },
          )
      }
      const [w, h] = size()
      if (gpu) camera = gpu.draw(mesh, { rotation: options.rotation, width: w, height: h })
      else {
        const factor = Math.min(1, Math.sqrt(1_048_576 / (w * h))),
          W = Math.max(1, Math.floor(w * factor)),
          H = Math.max(1, Math.floor(h * factor))
        const frame = rasterSite(mesh, options.rotation, W, H)
        if (canvas.width !== W) canvas.width = W
        if (canvas.height !== H) canvas.height = H
        const ctx = canvas.getContext('2d')
        check(ctx, 'Canvas 2D unavailable')
        const data = ctx.createImageData(W, H)
        data.data.set(frame.pixels)
        ctx.putImageData(data, 0, 0)
        camera = frame.camera
      }
      draws++
      graphicsLayer()
      state = 'ready'
      reason = undefined
    } catch (e) {
      fallback(e.message)
    }
  }
  function render(next = {}) {
    alive()
    check(
      next &&
        typeof next === 'object' &&
        Object.keys(next).every((k) =>
          ['floor', 'view', 'rotation', 'walls', 'furnished', 'style'].includes(k),
        ),
      'Invalid preview options',
    )
    const candidate = { ...options, ...next }
    if (candidate.floor === undefined) delete candidate.floor
    check(
      ['isometric', 'cutaway'].includes(candidate.view) &&
        ['auto', 'low', 'full', 'off'].includes(candidate.walls) &&
        typeof candidate.furnished === 'boolean' &&
        Number.isFinite(candidate.rotation),
      'Invalid preview options',
    )
    check(
      candidate.floor === undefined || info().parts.has(candidate.floor),
      'Unknown preview floor',
    )
    if (typeof candidate.style === 'object') candidate.style = resolveDrawing(candidate.style)
    check(
      typeof candidate.style === 'object' || styles.includes(candidate.style),
      'Invalid SVG style',
    )
    const prior = options
    options = candidate
    if (
      !nativeMode() &&
      Object.keys(next).every((k) => k === 'style') &&
      Object.hasOwn(next, 'style')
    )
      return
    try {
      show()
    } catch (e) {
      options = prior
      throw e
    }
  }
  function setBackend(value) {
    alive()
    check(['svg', 'gpu', 'cpu', 'auto'].includes(value), 'Unknown preview backend')
    if (value === requested && state === 'ready') return
    release()
    requested = value
    state = value === 'svg' ? 'idle' : 'loading'
    reason = undefined
    render()
  }
  function edit(command) {
    alive()
    const pending = store.stage(command)
    const id = unitData(pending.next).state.registry.has(selected) ? selected : undefined
    // The root anchor spans every storey. A change to an off-screen room's
    // envelope may move it even when the visible geometry stays unchanged.
    const visible =
      pending.receipt.floor === floor() ||
      ['reshape', 'removeRoom', 'addRoom'].includes(command.action)
    const plan = visible && nativeMode() ? vector(pending.next, id ?? null) : null
    lastEdit = pending.apply()
    selected = id
    if (plan) native(plan)
    else if (visible && lastEdit.visibleChanged) show()
    else if (visible && !nativeMode()) graphicsLayer()
    return lastEdit
  }
  function select(id) {
    alive()
    if (id === selected) return
    if (id !== undefined) info().get(id)
    selected = id
    if (nativeMode()) native()
    else graphicsLayer()
  }
  function frame() {
    const [w, h] = size(),
      s = Math.min(w / projection.w, h / projection.h)
    return [s, (w - projection.w * s) / 2, (h - projection.h * s) / 2]
  }
  function point(a) {
    alive()
    const e = info().get(a.element)
    if (e.level && e.level.id !== floor()) {
      store.scene().resolve(a)
      return null
    }
    const p = projection.point(a)
    if (!p) return null
    const [s, x, y] = frame()
    return [p[0] * s + x, p[1] * s + y]
  }
  function hit(x, y) {
    alive()
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    const [s, X, Y] = frame()
    return projection.hit((x - X) / s, (y - Y) / s)
  }
  if (win?.ResizeObserver) {
    observer = new win.ResizeObserver(() => {
      if (!destroyed && canvas && state === 'ready') show()
    })
    observer.observe(host)
  }
  setBackend(initial)
  binding?.start()
  return Object.freeze({
    render,
    setBackend,
    edit,
    select,
    point,
    hit,
    document: () => {
      alive()
      const d = model.document()
      if (presentation) d.overlays = structuredClone(presentation)
      return d
    },
    plan({ selection = true, labelPlacement = 'clear' } = {}) {
      alive()
      return store.scene().project({
        view: 'floor',
        overlays: presentation,
        labelPlacement,
        floor: floor(),
        style: options.style,
        furnished: options.furnished,
        selected: selection ? selected : undefined,
      })
    },
    exportSVG: () => {
      alive()
      return vector(store.scene(), null).svg
    },
    stats: () => ({
      requested,
      backend: nativeMode() ? 'svg' : gpu ? 'webgl2-geometry' : 'cpu-reference',
      state,
      reason,
      style: options.style,
      work: store.scene().workStats(),
      mesh: model.stats(),
      retained: vectorHost?.stats(),
      graphics: gpu?.stats() ?? lastStats,
      lastEdit,
      draws,
      selected,
    }),
    destroy() {
      if (destroyed) return
      destroyed = true
      binding?.close()
      observer?.disconnect()
      release()
      host.style.position = priorStyle
      host.replaceChildren()
    },
  })
}
