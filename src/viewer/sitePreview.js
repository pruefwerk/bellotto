import { resolveDrawing } from '../styles/drawing.js'
import { markerBinding } from '../annotations/markerChannel.js'
import { apartmentOpener } from '../annotations/anchors.js'
// Hybrid site viewer. Direct opaque geometry is a preview; annotations remain
// independently retained SVG, and native detailed site SVG is always exportable.
import { subtreeEdits } from '../engine/siteStructure.js'
import { siteStore, meshScreenPoint } from '../engine/siteMesh.js'
import { createMeshRenderer } from '../renderers/meshRenderer.js'
import { rasterSite } from '../renderers/siteRaster.js'
import { createRetainedRenderer } from './retained.js'
import { check, styles } from '../engine/geometry.js'

export function sitePreview(host, input, settings, previewScene) {
  const doc = host.ownerDocument,
    win = doc.defaultView
  const initial = settings.initialBackend ?? 'svg'
  check(['svg', 'gpu', 'cpu', 'auto'].includes(initial), 'Unknown site preview backend')
  const store = siteStore(input, true),
    model = store.model
  const snapshot = store.current().doc
  let scene = previewScene(store.current(), true)
  const canonical = () => (scene ??= previewScene(store.current()))
  let fixed, onlyFixed, liveElements, lastEdit, markerPass
  let requested = 'svg',
    backend = 'svg',
    state = 'idle',
    reason,
    options = { rotation: 0, building: undefined, style: 'siteframe' },
    aggregate = 'individual',
    selected
  let presentation = structuredClone(snapshot.overlays),
    index,
    independent,
    projection,
    renderer,
    layerHost,
    canvas,
    gpu,
    camera,
    mesh,
    viewport,
    observer,
    disposed = false
  let draws = 0,
    overlayUpdates = 0,
    sparseUpdates = 0,
    lastGraphics,
    resizeFrame = null
  const events = new win.AbortController(),
    signal = events.signal
  const priorStyle = host.style.position
  if (win.getComputedStyle(host).position === 'static') host.style.position = 'relative'
  const size = () => [Math.max(1, host.clientWidth), Math.max(1, host.clientHeight)]
  const emit = (type, detail) => host.dispatchEvent(new win.CustomEvent(type, { detail }))
  const alive = () => check(!disposed, 'Site preview disposed')
  function rebuildIndex() {
    index = new Map()
    independent = true
    liveElements = presentation
      .filter((item) => item.element !== undefined)
      .map((item) => item.element)
    onlyFixed = presentation.every((item) => ['marker', 'badge', 'icon'].includes(item.type))
    presentation.forEach((item, i) => {
      if (['label', 'callout'].includes(item.type)) independent = false
      if (item.attachment === undefined) return
      if (index.has(item.attachment)) {
        index.set(item.attachment, -1)
        independent = false
      } else index.set(item.attachment, i)
    })
  }
  const binding =
    settings.markerChannel &&
    markerBinding(settings.markerChannel, snapshot, (batch, items) =>
      batch ? patchMarkers(batch) : updateOverlays(items, true),
    )
  if (binding) {
    const first = binding.prepare(presentation)
    presentation = first.items
    first.commit()
  }
  rebuildIndex()
  function release() {
    if (gpu) {
      lastGraphics = gpu.stats()
      gpu.dispose()
      gpu = null
    }
    renderer?.destroy()
    renderer = null
    canvas?.remove()
    canvas = null
    layerHost?.remove()
    layerHost = null
    camera = mesh = viewport = projection = fixed = null
  }
  function initLayer(meshMode) {
    layerHost = doc.createElement('div')
    layerHost.style.cssText =
      'position:absolute;inset:0;overflow:hidden;' + (meshMode ? 'pointer-events:none;' : '')
    host.append(layerHost)
    renderer = createRetainedRenderer(layerHost, { retainMarkerTransforms: true })
  }
  const present = (overlays = presentation, group = aggregate, selection = selected) => ({
    overlays,
    aggregate: group,
    selected: selection,
    visibility: 'always',
    zoom: 1,
  })
  function prepare(items = presentation, group = aggregate, selection = selected) {
    // null explicitly clears selection; omitted arguments retain it.
    const p = { ...present(items, group), selected: selection ?? undefined }
    return backend === 'svg'
      ? canonical().project({ view: 'site', style: options.style, ...p })
      : model.project(mesh, camera, ...viewport, p)
  }
  function decorate(result) {
    const svg = layerHost.firstElementChild
    if (!svg) return
    svg.style.cssText =
      'display:block;width:100%;height:100%;' + (backend !== 'svg' ? 'pointer-events:none;' : '')
    // In mesh mode structural selection uses depth-tested canvas picking. Keep
    // annotation targets native and keyboard-accessible; do not intercept blank space.
    const seen = new Set()
    for (const node of svg.querySelectorAll('[data-attachments],[data-element]')) {
      const ids = node.dataset.attachments,
        element = node.dataset.element,
        key = ids ? 'a:' + ids : 'e:' + element
      if (seen.has(key)) {
        node.setAttribute('aria-hidden', 'true')
        node.removeAttribute('tabindex')
        continue
      }
      seen.add(key)
      if (backend !== 'svg') node.setAttribute('pointer-events', 'visiblePainted')
      node.setAttribute('tabindex', '0')
      node.setAttribute('role', 'button')
      if (!node.hasAttribute('aria-label')) node.setAttribute('aria-label', ids ?? element)
      node.setAttribute(
        'aria-pressed',
        String(ids ? ids.split(' ').includes(selected) : element === selected),
      )
    }
    return result
  }
  // A fresh plan is necessary for coincident labels, clustering, paths and
  // region geometry. Plain markers have stable keys, radii and ordering.
  function commit(candidate) {
    const result = renderer.commit(candidate)
    projection = candidate
    decorate(result)
    fixed = null
    if (backend !== 'svg' && candidate.layers.items.length === candidate.clusters.length) {
      const entries = new Map()
      for (let i = 0; i < candidate.clusters.length; i++) {
        const hit = candidate.clusters[i],
          key = candidate.layers.items[i].key
        if (hit.ids.length !== 1 || hit.box || !key.startsWith('pin:') || entries.has(hit.ids[0]))
          return result
        entries.set(hit.ids[0], { key, hit })
      }
      fixed = entries
    }
    return result
  }
  function moveMarkers(prior, edit) {
    if (
      !fixed ||
      !onlyFixed ||
      aggregate !== 'individual' ||
      prior.mesh?.building !== mesh.building ||
      prior.viewport?.[0] !== viewport[0] ||
      prior.viewport?.[1] !== viewport[1]
    )
      return false
    const local =
      edit &&
      ['cs', 'mid', 'factors'].every((k) => camera[k].every((v, i) => v === prior.camera[k][i]))
    const ids = local ? edit.changedAttachments : fixed.keys(),
      updates = []
    const refs = store.current().refs
    let count = 0
    for (const id of ids) {
      const entry = fixed.get(id)
      if (!entry) continue
      const [x, y] = meshScreenPoint(mesh, camera, refs.get(id).position, ...viewport)
      count++
      if (entry.hit.x !== x || entry.hit.y !== y) updates.push({ ...entry, x, y })
    }
    const empty = model.project(mesh, camera, ...viewport, { overlays: [] })
    if (!renderer.transformMarkers(updates)) return false
    for (const { hit, x, y } of updates) {
      hit.x = x
      hit.y = y
    }
    // Keep the new camera and geometry for blank-canvas picks. Native SVG
    // targets handle marker clicks, with the original 16 px hit area below.
    projection = empty
    markerPass = { mode: local ? 'local' : 'camera', projected: count, moved: updates.length }
    return true
  }
  function hitAt(x, y) {
    if (fixed && onlyFixed && aggregate === 'individual') {
      let top
      for (const { hit } of fixed.values())
        if (Math.hypot(x - hit.x, y - hit.y) <= hit.radius) top = hit
      if (top) return { attachments: [...top.ids] }
    }
    return projection.hit(x, y)
  }
  function updateBuilding(id, patch) {
    alive()
    const pending = store.stage(id, patch, liveElements)
    const next = pending.next
    let nextSelected = selected
    if (selected !== undefined && !next.addresses.has(selected)) {
      const part = next.parts.get(id)
      if (selected.startsWith(id + '/') && !part.has(selected)) nextSelected = undefined
    }
    const nativeScene = backend === 'svg' ? previewScene(next) : null
    const view = nativeScene?.project({
      view: 'site',
      style: options.style,
      ...present(),
      selected: nextSelected,
    })
    lastEdit = pending.apply()
    scene = nativeScene
    selected = nextSelected
    if (view) {
      commit(view)
      markerPass = { mode: 'plan', projected: view.clusters.length }
    } else if (!lastEdit.rebuiltBuildings) {
      if (!moveMarkers({ viewport, mesh, camera }, lastEdit)) {
        const plan = prepare()
        commit(plan)
        markerPass = { mode: 'plan', projected: plan.clusters.length }
      }
      overlayUpdates++
    } else if (options.building === undefined || options.building === id) draw(lastEdit)
    else markerPass = { mode: 'outside', projected: 0, moved: 0 }
    return lastEdit
  }

  function native(message) {
    if (backend !== 'svg' || !renderer) {
      release()
      backend = 'svg'
      initLayer(false)
    }
    state = message ? 'fallback' : 'ready'
    reason = message
    commit(prepare())
  }
  function initMesh(mode) {
    release()
    backend = mode === 'gpu' ? 'webgl2-geometry' : 'cpu-reference'
    canvas = doc.createElement('canvas')
    canvas.style.cssText = 'position:absolute;inset:0;display:block;width:100%;height:100%'
    canvas.setAttribute('role', 'img')
    canvas.setAttribute(
      'aria-label',
      'Simplified site massing; select an annotation or a visible building.',
    )
    host.append(canvas)
    initLayer(true)
    if (mode === 'gpu')
      gpu = createMeshRenderer(
        canvas,
        requested === 'auto' ? { ...settings, automatic: true } : settings,
        (message) => {
          if (!disposed) native(message)
        },
      )
  }
  function draw(edit) {
    if (requested === 'svg' || state === 'fallback') {
      native(state === 'fallback' ? reason : undefined)
      return
    }
    // Render first only from validated geometry/options. Overlay presentation is
    // managed separately; camera motion never mutates attachment data.
    try {
      const next = model.mesh({ building: options.building })
      const mode = requested === 'auto' ? 'gpu' : requested
      if (!renderer || backend !== (mode === 'gpu' ? 'webgl2-geometry' : 'cpu-reference'))
        initMesh(mode)
      const prior = { viewport, mesh, camera }
      viewport = size()
      const [w, h] = viewport
      if (gpu) camera = gpu.draw(next, { rotation: options.rotation, width: w, height: h })
      else {
        const scale = Math.min(1, Math.sqrt(1_048_576 / (w * h))),
          W = Math.max(1, Math.floor(w * scale)),
          H = Math.max(1, Math.floor(h * scale)),
          frame = rasterSite(next, options.rotation, W, H)
        if (canvas.width !== W) canvas.width = W
        if (canvas.height !== H) canvas.height = H
        const ctx = canvas.getContext('2d')
        check(ctx, 'Canvas 2D unavailable')
        const data = ctx.createImageData(W, H)
        data.data.set(frame.pixels)
        ctx.putImageData(data, 0, 0)
        camera = frame.camera
      }
      mesh = next
      draws++
      state = 'ready'
      reason = undefined
      if (!moveMarkers(prior, edit)) {
        const plan = prepare()
        commit(plan)
        markerPass = { mode: 'plan', projected: plan.clusters.length }
      }
    } catch (e) {
      native(e.message)
    }
  }
  function render(next = {}) {
    alive()
    check(
      next &&
        typeof next === 'object' &&
        Object.keys(next).every((k) => ['building', 'rotation', 'style'].includes(k)),
      'Invalid site preview options',
    )
    const candidate = { ...options, ...next }
    check(
      Number.isFinite(candidate.rotation) && Math.abs(candidate.rotation) <= 1e9,
      'Invalid camera rotation',
    )
    check(
      candidate.building === undefined ||
        snapshot.buildings.some((b) => b.id === candidate.building),
      'Unknown building scope',
    )
    if (typeof candidate.style === 'object') candidate.style = resolveDrawing(candidate.style)
    check(
      typeof candidate.style === 'object' || styles.includes(candidate.style),
      'Invalid SVG style',
    )
    options = candidate
    if (backend === 'svg' || Object.keys(next).some((k) => k !== 'style')) draw()
  }
  function setBackend(value) {
    alive()
    check(['svg', 'gpu', 'cpu', 'auto'].includes(value), 'Unknown site preview backend')
    if (requested !== value && gpu) release()
    requested = value
    state = 'idle'
    reason = undefined
    draw()
  }
  function updateOverlays(items, internal = false) {
    alive()
    check(Array.isArray(items), 'Expected overlay snapshot')
    const prepared = !internal && binding?.prepare(items)
    const next = prepared ? prepared.items : structuredClone(items)
    // Validate all overlays, including out-of-scope references, before commit.
    const candidate = prepare(next)
    commit(candidate)
    presentation = next
    rebuildIndex()
    overlayUpdates++
    if (prepared) prepared.commit()
  }
  function setAggregation(value) {
    alive()
    const candidate = prepare(presentation, value)
    commit(candidate)
    aggregate = value
    overlayUpdates++
  }
  function patchMarkers(patches) {
    alive()
    check(Array.isArray(patches), 'Expected marker patches')
    if (!patches.length) return
    const seen = new Set(),
      changes = []
    for (const patch of patches) {
      check(
        patch &&
          typeof patch === 'object' &&
          Object.keys(patch).every((k) => ['attachment', 'fill', 'text', 'path'].includes(k)),
        'Invalid marker patch',
      )
      const i = index.get(patch.attachment)
      check(i !== undefined && i >= 0 && !seen.has(i), 'Unknown, duplicate or ambiguous marker')
      seen.add(i)
      check(
        !Object.hasOwn(patch, 'path') || presentation[i].type === 'icon',
        'Only icons accept path changes',
      )
      changes.push([i, { ...presentation[i], ...patch }])
    }
    if (
      aggregate === 'individual' &&
      independent &&
      changes.every(([, item]) => ['marker', 'badge', 'icon'].includes(item.type))
    ) {
      const candidate = prepare(changes.map(([, item]) => item))
      // The retained renderer can safely skip hidden/out-of-scope markers. Existing
      // fixed marker geometry and keys are unchanged. No draw or full plan required.
      if (renderer.patchPresentation(candidate)) {
        for (const [i, item] of changes) presentation[i] = item
        sparseUpdates++
        overlayUpdates++
        // Fixed marker positions remain valid. Generated fragments retain native
        // pointer targets; patchPresentation preserves aria-pressed and focus.
        return
      }
    }
    const next = presentation.slice()
    for (const [i, item] of changes) next[i] = item
    updateOverlays(next, true)
  }
  function select(id) {
    alive()
    if (id !== undefined && !store.current().addresses.has(id)) store.current().get(id)
    const candidate = prepare(presentation, aggregate, id ?? null)
    selected = id
    commit(candidate)
    overlayUpdates++
  }
  function activate(e) {
    const node = e.target.closest?.('[data-attachments],[data-element]')
    if (node && layerHost.contains(node)) {
      if (node.dataset.attachments) {
        const ids = node.dataset.attachments.split(' ')
        select(ids[0])
        emit('attachment.select', { ids, selection: [ids[0]] })
      } else if (node.dataset.element) {
        select(node.dataset.element)
        emit('element.select', { ids: [node.dataset.element], selection: [node.dataset.element] })
      }
      return
    }
    if (e.target !== canvas || !projection) return
    const rect = canvas.getBoundingClientRect(),
      hit = hitAt(
        ((e.clientX - rect.left) * projection.w) / rect.width,
        ((e.clientY - rect.top) * projection.h) / rect.height,
      )
    if (hit?.element) {
      select(hit.element)
      emit('element.select', { ids: [hit.element], selection: [hit.element] })
    } else if (hit?.attachments) {
      select(hit.attachments[0])
      emit('attachment.select', { ids: hit.attachments, selection: [hit.attachments[0]] })
    }
  }
  host.addEventListener('click', activate, { signal })
  host.addEventListener(
    'keydown',
    (e) => {
      if (
        (e.key === 'Enter' || e.key === ' ') &&
        e.target.closest?.('[data-attachments],[data-element]')
      ) {
        e.preventDefault()
        activate(e)
      }
    },
    { signal },
  )
  if (win.ResizeObserver) {
    observer = new win.ResizeObserver(() => {
      if (disposed || backend === 'svg' || resizeFrame !== null) return
      resizeFrame = win.requestAnimationFrame(() => {
        resizeFrame = null
        if (!disposed && backend !== 'svg') draw()
      })
    })
    observer.observe(host)
  }
  setBackend(initial)
  binding?.start()
  const open = apartmentOpener(
    store.current,
    (id) => model.openApartment(id, { inherit: false }),
    () => ({ items: presentation, revision: overlayUpdates }),
  )
  return Object.freeze({
    render,
    setBackend,
    openApartment: (id, options) => {
      alive()
      return open(id, options)
    },
    editApartment(id, command) {
      alive()
      const result = model.editApartment(id, command)
      scene = null
      if (result.rebuiltBuildings || backend === 'svg') draw(result)
      return result
    },
    ...subtreeEdits(store.current, updateBuilding),
    updateBuilding,
    document: () => {
      alive()
      return { ...model.document(), overlays: structuredClone(presentation) }
    },
    updateOverlays,
    setAggregation,
    patchMarkers: binding ? binding.publish : patchMarkers,
    select,
    point: (a) => projection?.point(a) ?? null,
    exportSVG: () => {
      alive()
      return canonical().render({ view: 'site', style: options.style, ...present() })
    },
    stats: () => ({
      requested,
      backend,
      state,
      reason,
      rotation: options.rotation,
      building: options.building,
      draws,
      overlayUpdates,
      sparseUpdates,
      mesh: model.stats(),
      architecture: store.cacheStats(),
      vertices: mesh?.vertexCount ?? 0,
      meshBytes: mesh ? mesh.vertexCount * 28 : 0,
      lastEdit,
      markerPass: markerPass && { ...markerPass },
      graphics: gpu?.stats() ?? lastGraphics,
      retained: renderer?.stats(),
    }),
    destroy() {
      if (disposed) return
      disposed = true
      binding?.close()
      events.abort()
      observer?.disconnect()
      if (resizeFrame !== null) win.cancelAnimationFrame(resizeFrame)
      release()
      host.style.position = priorStyle
    },
  })
}
