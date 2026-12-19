import { navigation } from './tourPaths.js'
import { controls } from './tourControls.js'
import { journey, angles, looking } from './tourJourney.js'
import { targets, projectPins, inspector } from './tourTargets.js'
import { readPlan, transform, levelOf } from './tourPlan.js'
import { perspective, orbitPose, sub, add } from './tourCamera.js'
import { observeSurface } from './tourSurface.js'
import { tourCache } from './tourCache.js'
import { tourMarkers } from './tourMarkers.js'
import { intersect } from './tourBatch.js'
import { createGL } from './tourGL.js'
import { panel, floorPlan, updateHeading } from './tourPanel.js'

export function createTourViewer(host, input, options = {}) {
  let plan = readPlan(input, options)
  if (
    !['auto', 'low', 'high'].includes(options.quality ?? 'auto') ||
    !['day', 'dusk', 'night'].includes(options.lighting ?? 'day') ||
    !plan.modes.includes(options.mode ?? 'overview')
  )
    throw Error('Invalid tour viewer options')
  if (!host?.ownerDocument || !host.append) throw Error('Expected a tour host')
  for (const a of options.annotations ?? []) {
    if (
      typeof a.title !== 'string' ||
      typeof a.element !== 'string' ||
      (a.photo && (!a.photo.alt || !a.photo.src))
    )
      throw Error('Expected annotation title, element and alternative text for photos')
  }
  let markers = tourMarkers(plan, options.markerChannel, changed)
  const { shell, get, root } = panel(host, options.controls !== false)
  const canvas = get('canvas'),
    map = get('.map'),
    floor = get('.switch'),
    rooms = get('.rooms'),
    pins = get('.pins')
  const objects = get('.objects'),
    details = inspector(get, root, (id) => goTo(id))
  const reduced = () =>
    options.reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches
  let nav,
    entries = [],
    mapKey,
    animation,
    transfer,
    prior,
    panelTimer
  const orbits = new Map()
  const listeners = new Set()
  let overlayFrame,
    staticEntries = [],
    degraded,
    suspendedMode
  const visible = () => !disposed && surface.visible()
  const stats = {
    frames: 0,
    uploads: 0,
    uploadBytes: 0,
    bytes: 0,
    builds: 0,
    fallbacks: 0,
    gpuBytes: 0,
    overlayFrames: 0,
  }
  const cache = tourCache(stats)
  function changed() {
    if (!disposed && !overlayFrame)
      overlayFrame = requestAnimationFrame(() => {
        overlayFrame = null
        if (disposed) return
        refreshEntries()
        populateItems()
        if (visible()) label()
        const active = entries.find((e) => e.key === objects.value)
        if (active?.attachment && !get('.detail').hidden) details.show(active, false)
        stats.overlayFrames++
        emit('markers')
      })
  }
  function refreshEntries() {
    entries = [
      ...staticEntries,
      ...markers.list(scope).map((m) => ({ ...m, key: 'marker/' + m.attachment })),
    ]
  }
  const find = (id) => plan.stops.find((s) => s.id === id)
  let stop = find(plan.initial),
    scope,
    mode = 'overview',
    selected = null,
    pose,
    camera,
    batch,
    backend,
    reason,
    disposed = false
  let light = options.lighting ?? 'day',
    pass = 'beauty'
  function setLighting(value) {
    if (disposed) throw Error('Tour disposed')
    if (!['day', 'dusk', 'night'].includes(value)) throw Error('Invalid lighting')
    light = value
    for (const button of root.querySelectorAll('[data-light]'))
      button.setAttribute('aria-pressed', String(button.dataset.light === value))
    get('.frame').style.background =
      value === 'day'
        ? ''
        : value === 'dusk'
          ? 'linear-gradient(#8796b7,#ffd3aa 63%,#b1aa9f)'
          : 'linear-gradient(#142031,#405267)'
    if (scope) {
      draw()
      emit('lighting')
    }
  }
  get('.lights').hidden = false
  get('.lights').onclick = (e) => {
    if (e.target.dataset.light) setLighting(e.target.dataset.light)
  }
  setLighting(light)
  let yaw = 0.48,
    pitch = 0.98,
    zoom = 1,
    frame
  const choices = () => plan.stops.filter((s) => s.scope === scope.id && s.kind === 'room')
  const focus = () =>
    choices().find((s) => s.available && s.roomKind === 'living') ??
    choices().find((s) => s.available)
  const start = (s) => (s.exterior ? 'overview' : 'floor/' + s.id)
  function option(select, text, value) {
    const el = host.ownerDocument.createElement('option')
    el.value = value
    el.textContent = text
    select.append(el)
    return el
  }
  function populate() {
    floor.replaceChildren()
    for (const s of plan.scopes) option(floor, s.exterior ? 'Exterior' : s.name, start(s))
    floor.hidden = plan.scopes.length < 2
  }
  populate()
  function populateItems() {
    objects.replaceChildren()
    option(objects, 'Details', '')
    for (const entry of entries) option(objects, entry.title, entry.key ?? entry.element)
    objects.hidden = !entries.length
    const current =
      entries.find((t) => t.key && t.key === objects.dataset.selected && t.element === selected) ??
      entries.find((t) => t.element === selected)
    objects.value = current ? (current.key ?? current.element) : ''
  }
  function message(text) {
    get('.message').textContent = text ?? ''
    get('.message').hidden = !text
  }
  function update() {
    const list = choices()
    rooms.replaceChildren()
    option(rooms, 'Rooms', '')
    for (const s of list) option(rooms, s.name + (s.available ? '' : ' · Plan'), s.id)
    rooms.hidden = !list.length
    rooms.value = stop.kind === 'room' ? stop.id : ''
    floor.value = start(scope)
    const inside = stop.kind === 'room' && mode !== 'plan'
    get('.stride').hidden = mode !== 'walk'
    get('.walk').hidden = !inside
    get('.walk').setAttribute('aria-pressed', String(mode === 'walk'))
    get('.prev').hidden = get('.next').hidden = !inside || list.length < 2
    get('.brand span').textContent = stop.name
    populateItems()
    get('.enter').hidden =
      stop.kind === 'room' ||
      (!scope.exterior && !focus()) ||
      (scope.exterior && plan.scopes.length === 1)
    get('.enter').textContent = scope.exterior
      ? plan.scopes.length === 2
        ? 'Enter house'
        : 'Open apartment'
      : 'Enter'
    get('.plan').textContent = mode === 'plan' ? '3D view' : 'Plan'
    get('.plan').disabled = !!reason
    get('.back').hidden = stop.id === plan.initial && mode === 'overview'
    get('.zoom').hidden = mode === 'plan'
    map.hidden = mode === 'overview'
    map.classList.toggle('mini', mode !== 'plan')
    canvas.hidden = mode === 'plan'
    message(
      reason ??
        stop.reason ??
        (scope.exterior ? plan.diagnostics.find((s) => s.startsWith('Exterior only')) : null),
    )
  }
  function label() {
    pins.replaceChildren()
    if (mode === 'plan' || !batch || options.controls === false) return
    const candidates = entries.filter((t) => t.annotated)
    if (mode === 'overview' && !scope.exterior) {
      const first = focus()
      for (const s of choices().sort((a, b) => Number(b === first) - Number(a === first))) {
        if (s.available)
          candidates.push({
            element: s.id,
            title: s.name,
            visit: true,
            point: s.focus,
            members: entries.filter((e) => e.room === s.id).map((t) => t.element),
          })
      }
    }
    projectPins(
      pins,
      camera,
      batch,
      mode !== 'overview',
      candidates,
      shell.clientWidth,
      shell.clientHeight,
    )
  }
  function fallback(error) {
    const was = mode
    cancel()
    reason = error.message || 'WebGL 2 unavailable'
    stats.fallbacks++
    suspendedMode = was
    backend?.dispose()
    backend = null
    mode = 'plan'
    update()
    render()
    emit('fallback')
  }
  function draw() {
    if (!visible()) return
    try {
      render()
    } catch (error) {
      if (mode === 'plan') throw error
      fallback(error)
    }
  }
  function render() {
    const w = shell.clientWidth,
      h = shell.clientHeight
    if (!w || !h) return
    if (stop.kind !== 'room' || !stop.available)
      pose = orbitPose(
        stop.bounds ?? scope.bounds,
        scope.exterior,
        w / h,
        yaw,
        pitch,
        zoom * (scope.exterior ? 1 : 1.04),
      )
    const adjusted =
      stop.kind === 'room' && w < h
        ? { ...pose, fov: Math.min(96, pose.fov * Math.sqrt(h / w)) }
        : pose
    const t = Math.tan((adjusted.fov * Math.PI) / 360)
    const near = plan.body.near * Math.min(1, 2 / Math.hypot(1, t, (t * w) / h))
    camera = perspective(adjusted, w, h, scope.bounds, near)
    canvas.style.filter = mode === 'overview' ? 'drop-shadow(0 18px 14px #2817022b)' : 'none'
    canvas.style.background =
      light === 'day' && mode !== 'overview'
        ? 'linear-gradient(#87bad9,#e3f3f8 39%,#e0dfbf 76%)'
        : ''
    if (mode !== 'overview') {
      const key = JSON.stringify([scope.id, mode, stop.id, selected])
      if (key !== mapKey) {
        map.innerHTML = floorPlan(
          plan,
          scope,
          pose,
          stop.kind === 'room' ? stop.id : null,
          mode !== 'plan',
          selected,
        )
        mapKey = key
      } else if (stop.kind === 'room') updateHeading(map, scope, pose, mode !== 'plan')
    }
    if (mode === 'plan') {
      pins.replaceChildren()
      return
    }
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2200000 / (w * h)))
    const W = Math.round(w * ratio),
      H = Math.round(h * ratio)
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W
      canvas.height = H
    }
    const ppm = (h * camera.lens[1]) / (2 * Math.hypot(...sub(pose.eye, pose.target)))
    const detail =
      degraded || options.quality === 'low'
        ? 'low'
        : options.quality === 'high' ||
            mode !== 'overview' ||
            ppm > (batch?.detail === 'high' ? 32 : 44)
          ? 'high'
          : 'low'
    if (batch?.detail !== detail) {
      try {
        batch = cache.get(plan, scope, detail)
      } catch (e) {
        if (detail !== 'high' || !(e instanceof RangeError)) throw e
        degraded = e.message
        batch = cache.get(plan, scope, 'low')
      }
      stats.detail = batch.detail
    }
    backend.draw(batch, camera, mode !== 'overview', light, pass, batch.detail === 'low')
    label()
  }
  const redraw = () => {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = null
        draw()
      })
  }
  function emit(type) {
    for (const listener of listeners)
      listener({
        type,
        stop: stop.id,
        scope: scope.id,
        mode,
        selection: selected,
        transfer,
        lighting: light,
      })
  }
  function cancel() {
    if (!animation) return
    cancelAnimationFrame(animation.frame)
    animation.resolve(false)
    animation = null
    canvas.style.opacity = ''
    emit('cancel')
  }
  function notify(text) {
    clearTimeout(panelTimer)
    message(reason ?? text)
    if (!reason) panelTimer = setTimeout(() => message(null), 2500)
  }
  function enter(nextScope) {
    if (scope === nextScope) return
    if (scope) orbits.set(scope.id, { yaw, pitch, zoom })
    scope = nextScope
    batch = mapKey = null
    const saved = orbits.get(scope.id)
    yaw = saved?.yaw ?? 0.48
    pitch = saved?.pitch ?? (scope.exterior ? 0.52 : 0.97)
    zoom = saved?.zoom ?? 1
    staticEntries = targets(plan, scope, options.annotations ?? [])
    degraded = null
    refreshEntries()
    nav = scope.exterior
      ? null
      : navigation(levelOf(plan, scope), {
          ...plan.body,
          connected: (a, b) => {
            const seen = new Set([scope.prefix + a])
            for (const id of seen)
              for (const e of plan.transitions)
                if (e.clear) {
                  if (e.from === id) seen.add(e.to)
                  if (e.to === id) seen.add(e.from)
                }
            return seen.has(scope.prefix + b)
          },
        })
  }
  function locate() {
    const room = nav.room(transform(scope, pose.eye, true))
    const here = room && find(scope.prefix + room)
    if (here && here !== stop && here.available) {
      stop = here
      selected = here.id
      update()
      emit('room')
    }
  }
  function goTo(id) {
    if (disposed) throw Error('Tour disposed')
    const next = find(id)
    if (!next) throw Error('Unknown tour stop ' + id)
    const nextScope = plan.scopes.find((s) => s.id === next.scope)
    const indoors =
      scope && stop.kind === 'room' && mode !== 'plan' && next.kind === 'room' && next.available
    cancel()
    details.close(false)
    clearTimeout(panelTimer)
    const path =
      indoors && scope === nextScope
        ? nav.route(transform(scope, pose.eye, true), transform(scope, next.eye, true))
        : null
    transfer = path
      ? 'walk'
      : scope && scope !== nextScope
        ? 'transfer'
        : indoors
          ? 'direct'
          : 'cut'
    const finish = () => {
      enter(nextScope)
      stop = next
      selected = next.kind === 'room' ? id : null
      mode = reason || !next.available ? 'plan' : next.kind === 'room' ? 'visit' : 'overview'
      prior = mode === 'plan' ? 'overview' : mode
      pose = next.available ? next : find(start(scope))
      update()
      draw()
      if (transfer === 'direct') notify('Direct visit · No clear walking route')
      if (transfer === 'transfer' && !scope.exterior && plan.scopes.length > 2)
        notify('Transferred to ' + scope.name)
      emit('arrive')
      return true
    }
    if (reduced() || !indoors || !visible()) return Promise.resolve(finish())
    const travel =
      path &&
      journey(
        pose,
        next,
        path.map((p) => transform(scope, p)),
      )
    if (travel && travel.length < 0.01) return Promise.resolve(finish())
    const duration = travel ? travel.duration : 170
    mode = 'visit'
    return new Promise((resolve) => {
      let last,
        elapsed = 0
      const task = { resolve, destination: next.id }
      function tick(time) {
        if (animation !== task) return
        if (!visible()) return cancel()
        elapsed += last === undefined ? 0 : Math.min(120, time - last)
        last = time
        const t = elapsed / duration
        if (t >= 1 || reduced()) {
          animation = null
          canvas.style.opacity = ''
          resolve(finish())
          if (!travel && !reduced())
            canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 })
          return
        }
        if (travel) {
          pose = travel.at(t)
          locate()
          draw()
        } else canvas.style.opacity = String(1 - t)
        if (animation === task) task.frame = requestAnimationFrame(tick)
      }
      animation = task
      task.frame = requestAnimationFrame(tick)
      emit('depart')
    })
  }
  function setMode(value) {
    if (disposed) throw Error('Tour disposed')
    if (value === mode) return
    if (value === 'plan') {
      cancel()
      prior = mode
      mode = 'plan'
      details.close(false)
      if (root.activeElement === canvas) get('.plan').focus({ preventScroll: true })
    } else if (reason) throw Error(reason)
    else if (value === 'overview') return goTo(start(scope))
    else if (['walk', 'visit'].includes(value) && focus()) {
      cancel()
      if (stop.kind !== 'room' || !stop.available) goTo(focus().id)
      if (value === 'walk' && !nav.valid(transform(scope, pose.eye, true)))
        throw Error('Insufficient clearance to walk here')
      mode = value
    } else throw Error('Unsupported tour mode')
    update()
    draw()
    emit('mode')
  }
  function back() {
    if (details.close()) return
    if (mode === 'plan' && !reason) {
      if (!stop.available) return goTo(start(scope))
      mode = prior ?? 'overview'
      update()
      draw()
      emit('mode')
    } else if (stop.kind === 'room') return goTo(start(scope))
    else if (plan.scopes[0].exterior && scope !== plan.scopes[0]) return goTo('overview')
    else return goTo(plan.initial)
  }
  function reset() {
    yaw = 0.48
    pitch = scope.exterior ? 0.52 : 0.97
    zoom = 1
    cancel()
    if (stop.kind === 'room' && stop.available) pose = stop
    return goTo(stop.id)
  }
  function step(direction) {
    const list = choices().filter((s) => s.available)
    const i = list.findIndex((s) => s.id === (animation?.destination ?? stop.id))
    if (list.length) return goTo(list[(i + list.length + direction) % list.length].id)
  }
  function magnify(k) {
    cancel()
    if (mode === 'overview') zoom = Math.max(0.55, Math.min(3, zoom * k))
    else pose = { ...pose, fov: Math.max(34, Math.min(88, pose.fov / k)) }
    redraw()
  }
  function turn(dx, dy) {
    cancel()
    if (mode === 'overview') {
      yaw += dx
      pitch = Math.max(0.12, Math.min(1.52, pitch + dy))
    } else {
      const [a, b] = angles(pose)
      pose = looking(pose.eye, a + dx, Math.max(-1.35, Math.min(1.35, b + dy)), pose.fov)
    }
    redraw()
  }
  function move(forward, right = 0) {
    if (mode !== 'walk' || ![forward, right].every(Number.isFinite))
      throw Error('Expected walk movement in metres')
    const direction = angles(pose)[0] - (scope.angle * Math.PI) / 180
    const c = Math.cos(direction),
      s = Math.sin(direction)
    const local = transform(scope, pose.eye, true)
    const eye = transform(
      scope,
      nav.slide(local, [c * forward + s * right, s * forward - c * right]),
    )
    pose = { ...pose, eye, target: add(eye, sub(pose.target, pose.eye)) }
    locate()
    redraw()
  }
  function pick(x, y) {
    if (
      batch &&
      camera &&
      mode !== 'plan' &&
      x >= 0 &&
      y >= 0 &&
      x < shell.clientWidth &&
      y < shell.clientHeight
    )
      return intersect(batch, camera.eye, camera.ray(x, y), mode !== 'overview')
  }
  function select(id) {
    if (disposed) throw Error('Tour disposed')
    const entry =
      entries.find((t) => (t.key ?? t.element) === id) ?? entries.find((t) => t.element === id)
    const room = choices().find((s) => s.id === id)
    if (!entry && !room) throw Error('Unknown object ' + id)
    cancel()
    selected = entry?.element ?? id
    objects.dataset.selected = entry?.key ?? ''
    if (options.controls !== false && entry) details.show(entry)
    objects.value = entry ? (entry.key ?? id) : ''
    draw()
    emit('select')
  }
  function tap(x, y) {
    const id = pick(x, y)?.element
    if (entries.some((e) => e.element === id)) select(id)
    else if (mode === 'overview' && choices().some((s) => s.id === id)) goTo(id)
    else if (mode === 'overview' && scope.exterior && id) {
      const b = plan.document.buildings.find((b) => id === b.id || id.startsWith(b.id + '/'))
      const unit = b && plan.scopes.find((s) => s.apartment?.startsWith(b.id + '/'))
      if (unit) goTo(start(unit))
      else if (b) goTo('building/' + b.id)
    }
  }
  const togglePlan = () => (mode === 'plan' ? back() : setMode('plan'))
  const detach = controls(shell, canvas, {
    turn,
    magnify,
    move,
    select: tap,
    back,
    reset,
    step,
    togglePlan,
    walking: () => mode === 'walk',
    active: () => mode !== 'plan' && visible(),
  })
  get('.detail').onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      details.close()
    }
  }
  floor.onchange = () => goTo(floor.value)
  rooms.onchange = () => goTo(rooms.value || start(scope))
  objects.onchange = () => (objects.value ? select(objects.value) : details.close())
  get('.back').onclick = back
  get('.plan').onclick = togglePlan
  get('.enter').onclick = () => goTo(scope.exterior ? start(plan.scopes[1]) : focus().id)
  get('.prev').onclick = () => step(-1)
  get('.next').onclick = () => step(1)
  get('.stride').children[0].onclick = () => move(-0.28)
  get('.stride').children[1].onclick = () => move(0.28)
  get('.walk').onclick = () => {
    try {
      setMode(mode === 'walk' ? 'visit' : 'walk')
      canvas.focus({ preventScroll: true })
      if (mode === 'walk') notify('Walk with W A S D · Turn with arrows')
    } catch (e) {
      notify(e.message)
    }
  }
  pins.onclick = map.onclick = (e) => {
    const item = e.target.closest('[data-item]'),
      room = e.target.closest('[data-room]')
    if (item && entries.some((t) => (t.key ?? t.element) === item.dataset.item))
      select(item.dataset.item)
    else if (room) goTo(room.dataset.room)
  }
  const buttons = get('.zoom').children
  buttons[0].onclick = () => magnify(1.16)
  buttons[1].onclick = () => magnify(1 / 1.16)
  buttons[2].onclick = reset
  function replace(input, settings = {}) {
    if (disposed) throw Error('Tour disposed')
    if (settings.expectedRevision !== undefined && settings.expectedRevision !== plan.revision)
      throw Error('Stale tour revision')
    const next = readPlan(input, {
      ...plan.body,
      presentation: plan.presentation,
      ...settings,
      revision: settings.revision ?? plan.revision + 1,
    })
    if (next.revision <= plan.revision) throw Error('Stale tour revision')
    const nextMarkers = tourMarkers(next, options.markerChannel, changed)
    const choice =
      next.source === plan.source && next.stops.find((s) => s.id === stop.id && s.available)
    nextMarkers.start()
    cancel()
    markers.close()
    markers = nextMarkers
    if (next.source !== plan.source) orbits.clear()
    else orbits.set(scope.id, { yaw, pitch, zoom })
    plan = next
    scope = null
    stop = choice || find(plan.initial)
    populate()
    goTo(stop.id)
    emit('replace')
  }
  function setup() {
    try {
      if (options.webgl === false) throw Error('WebGL disabled · Showing the floor plan')
      backend = createGL(canvas, stats)
      reason = undefined
    } catch (e) {
      reason = e.message
      stats.fallbacks++
    }
  }
  const surface = observeSurface(shell, canvas, {
    redraw,
    cancel,
    lost: () => fallback(new Error('Graphics context lost · Showing the plan')),
    restore() {
      setup()
      if (!reason) {
        mode = stop.available ? (suspendedMode ?? 'overview') : 'plan'
        update()
        draw()
        emit('restored')
      } else message(reason)
    },
  })
  function destroy() {
    if (disposed) return
    disposed = true
    listeners.clear()
    detach()
    cancel()
    clearTimeout(panelTimer)
    markers.close()
    surface.close()
    cancelAnimationFrame(overlayFrame)
    cancelAnimationFrame(frame)
    cache.close()
    backend?.dispose(true)
    shell.remove()
    batch = null
  }
  try {
    setup()
    goTo(stop.id)
    if (options.mode && !reason) {
      if (scope.exterior && ['walk', 'visit'].includes(options.mode)) goTo(start(plan.scopes[1]))
      setMode(options.mode)
    }
    markers.start()
  } catch (error) {
    destroy()
    throw error
  }
  return {
    replace,
    goTo,
    setMode,
    reset,
    setLighting,
    select,
    move,
    back,
    pick,
    next: () => step(1),
    previous: () => step(-1),
    subscribe(fn) {
      if (disposed || typeof fn !== 'function') throw Error('Expected listener on mounted viewer')
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    ...(options.review
      ? {
          review(value, view = 'beauty') {
            pass = view
            pose = value ?? stop
            draw()
          },
        }
      : {}),
    getState: () => ({
      backend: backend ? 'webgl2' : 'svg',
      reason,
      lighting: light,
      mode,
      stop: stop.id,
      scope: scope.id,
      selection: selected,
      pose: structuredClone(pose),
      revision: plan.revision,
      markers: disposed ? [] : markers.list(scope),
      stats: { ...stats },
      transfer,
      transition: animation?.destination ?? null,
      modes: reason ? ['plan'] : plan.modes.slice(),
      diagnostics: [
        ...plan.diagnostics,
        ...(degraded ? [degraded] : []),
        ...(batch?.diagnostics ?? []),
      ],
    }),
    destroy,
  }
}
