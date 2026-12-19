import { compileTour } from './tourPlan.js'
import { perspective, orbitPose, sub, add } from './tourCamera.js'
import { makeBatch, intersect } from './tourBatch.js'
import { createGL } from './tourGL.js'
import { panel, floorPlan } from './tourPanel.js'

export function createTourViewer(host, input, options = {}) {
  const plan = input?.kind === 'bellotto-tour' ? input : compileTour(input, options)
  const { shell, get, root } = panel(host, options.controls !== false)
  const canvas = get('canvas'),
    map = get('.map'),
    floor = get('.switch'),
    rooms = get('.rooms'),
    pins = get('.pins')
  const stats = { frames: 0, uploads: 0, uploadBytes: 0, bytes: 0, builds: 0 }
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
    if (scope) draw()
  }
  get('.lights').hidden = false
  get('.lights').onclick = (e) => {
    if (e.target.dataset.light) setLighting(e.target.dataset.light)
  }
  setLighting(light)
  let yaw = 0.48,
    pitch = 0.98,
    zoom = 1,
    drag,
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
  for (const s of plan.scopes) option(floor, s.name, start(s))
  floor.hidden = plan.scopes.length < 2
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
    get('.brand span').textContent = stop.name
    get('.enter').hidden =
      stop.kind === 'room' ||
      (!scope.exterior && !focus()) ||
      (scope.exterior && plan.scopes.length === 1)
    get('.enter').textContent = scope.exterior ? 'Open apartment' : 'Enter'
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
  function draw() {
    if (disposed) return
    const w = shell.clientWidth,
      h = shell.clientHeight
    if (!w || !h) return
    if (stop.kind !== 'room')
      pose = orbitPose(
        stop.bounds,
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
    camera = perspective(adjusted, w, h, scope.bounds, plan.body.near)
    canvas.style.filter = mode === 'overview' ? 'drop-shadow(0 18px 14px #2817022b)' : 'none'
    canvas.style.background =
      light === 'day' && mode === 'visit' ? 'linear-gradient(#87bad9,#e3f3f8 39%,#e0dfbf 76%)' : ''
    if (mode !== 'overview')
      map.innerHTML = floorPlan(
        plan,
        scope,
        pose,
        stop.kind === 'room' ? stop.id : null,
        mode !== 'plan',
      )
    pins.replaceChildren()
    if (mode === 'plan') return
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2200000 / (w * h)))
    const W = Math.round(w * ratio),
      H = Math.round(h * ratio)
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W
      canvas.height = H
    }
    const ppm = (h * camera.lens[1]) / (2 * Math.hypot(...sub(pose.eye, pose.target)))
    const detail =
      options.quality === 'low'
        ? 'low'
        : options.quality === 'high' ||
            mode !== 'overview' ||
            ppm > (batch?.detail === 'high' ? 32 : 44)
          ? 'high'
          : 'low'
    if (batch?.detail !== detail) {
      batch = makeBatch(plan, scope, detail)
      stats.builds++
      stats.detail = detail
    }
    backend.draw(batch, camera, mode !== 'overview', light, pass, options.quality === 'low')
    if (mode === 'overview' && options.controls !== false) {
      const used = []
      for (const s of choices().sort((a, b) => Number(b === focus()) - Number(a === focus()))) {
        if (!s.available) continue
        const q = camera.project(s.focus)
        if (
          !q ||
          q[0] < 57 ||
          q[0] > w - 57 ||
          q[1] < 86 ||
          q[1] > h - 88 ||
          used.some(([x, y]) => Math.abs(x - q[0]) < 114 && Math.abs(y - q[1]) < 42)
        )
          continue
        used.push(q)
        const pin = host.ownerDocument.createElement('button')
        pin.className = 'pin'
        pin.textContent = s.name
        pin.dataset.room = s.id
        pin.style.left = q[0] + 'px'
        pin.style.top = q[1] + 'px'
        pins.append(pin)
      }
    }
  }
  const redraw = () => {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = null
        draw()
      })
  }
  function goTo(id) {
    if (disposed) throw Error('Tour disposed')
    const next = find(id)
    if (!next) throw Error('Unknown tour stop ' + id)
    const nextScope = plan.scopes.find((s) => s.id === next.scope)
    if (scope !== nextScope) {
      batch = null
      yaw = 0.48
      pitch = nextScope.exterior ? 0.52 : 0.97
      zoom = 1
    }
    scope = nextScope
    stop = next
    selected = next.kind === 'room' ? id : null
    mode = reason || !next.available ? 'plan' : next.kind === 'room' ? 'visit' : 'overview'
    pose = next.available ? next : find(start(scope))
    update()
    draw()
    return Promise.resolve(true)
  }
  function setMode(value) {
    if (value === 'plan') {
      mode = 'plan'
      update()
      draw()
    } else if (value === 'overview') goTo(start(scope))
    else if (value === 'visit' && focus()) goTo(stop.kind === 'room' ? stop.id : focus().id)
    else throw Error('Unsupported tour mode')
  }
  function back() {
    if (mode === 'plan' && !reason) {
      mode = stop.kind === 'room' && stop.available ? 'visit' : 'overview'
      if (!stop.available) return goTo(start(scope))
      update()
      draw()
    } else goTo(stop.kind === 'room' ? start(scope) : plan.initial)
  }
  function magnify(k) {
    if (mode === 'overview') zoom = Math.max(0.55, Math.min(3, zoom * k))
    else pose = { ...pose, fov: Math.max(34, Math.min(88, pose.fov / k)) }
    redraw()
  }
  floor.onchange = () => goTo(floor.value)
  rooms.onchange = () => goTo(rooms.value || start(scope))
  get('.back').onclick = back
  get('.plan').onclick = () => (mode === 'plan' ? back() : setMode('plan'))
  get('.enter').onclick = () => goTo(scope.exterior ? start(plan.scopes[1]) : focus().id)
  pins.onclick = map.onclick = (e) => {
    const room = e.target.closest('[data-room]')
    if (room) goTo(room.dataset.room)
  }
  const buttons = get('.zoom').children
  buttons[0].onclick = () => magnify(1.16)
  buttons[1].onclick = () => magnify(1 / 1.16)
  function reset() {
    yaw = 0.48
    pitch = scope.exterior ? 0.52 : 0.97
    zoom = 1
    goTo(stop.id)
  }
  buttons[2].onclick = reset
  canvas.onpointerdown = (e) => {
    canvas.focus({ preventScroll: true })
    canvas.setPointerCapture(e.pointerId)
    drag = [e.clientX, e.clientY]
  }
  canvas.onpointermove = (e) => {
    if (!drag) return
    const dx = (e.clientX - drag[0]) * 0.006,
      dy = (e.clientY - drag[1]) * 0.006
    drag = [e.clientX, e.clientY]
    if (mode === 'overview') {
      yaw += dx
      pitch = Math.max(0.1, Math.min(1.52, pitch + dy))
    } else {
      const [x, y, z] = sub(pose.target, pose.eye),
        a = Math.atan2(y, x) + dx,
        b = Math.max(-1.35, Math.min(1.35, Math.atan2(z, Math.hypot(x, y)) + dy))
      pose = { ...pose, target: add(pose.eye, [Math.cos(a), Math.sin(a), Math.tan(b)]) }
    }
    redraw()
  }
  canvas.onlostpointercapture = canvas.onpointerup = canvas.onpointercancel = () => (drag = null)
  canvas.onwheel = (e) => {
    if (root.activeElement === canvas || e.ctrlKey) {
      e.preventDefault()
      magnify(Math.exp(-0.001 * e.deltaY))
    }
  }
  shell.onkeydown = (e) => {
    if (e.key === 'Escape') back()
  }
  try {
    backend = createGL(canvas, stats)
  } catch (e) {
    reason = e.message
  }
  goTo(stop.id)
  if (options.mode) setMode(options.mode)
  const observer = new ResizeObserver(redraw)
  observer.observe(shell)
  return {
    goTo,
    setMode,
    reset,
    setLighting,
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
      stats: { ...stats },
    }),
    pick: (x, y) => batch && intersect(batch, camera.eye, camera.ray(x, y), mode !== 'overview'),
    destroy() {
      if (disposed) return
      disposed = true
      observer.disconnect()
      cancelAnimationFrame(frame)
      backend?.dispose()
      shell.remove()
      batch = null
    },
  }
}
