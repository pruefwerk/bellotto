import { levelOf, transform } from './tourPlan.js'
import { intersect } from './tourBatch.js'
import { sub, unit } from './tourCamera.js'

export function targets(plan, scope, annotations) {
  const entries = []
  const add = (element, title, point, room) => {
    const info = annotations.find((a) => a.element === element)
    entries.push({ element, title, point, room, ...info, annotated: !!info })
  }
  if (scope.exterior) {
    for (const f of plan.document.features)
      add(f.id, f.name ?? f.kind, [f.x + f.width / 2, f.y + f.depth / 2, 0])
    for (const b of plan.document.buildings)
      add(b.id, b.name ?? b.id, plan.stops.find((s) => s.id === 'building/' + b.id).focus)
  } else {
    const l = levelOf(plan, scope)
    for (const r of l.spaces) {
      const room = scope.prefix + r.id
      const stop = plan.stops.find((s) => s.id === room)
      if (annotations.some((a) => a.element === room)) add(room, stop.name, stop.focus, room)
      for (const i of r.items)
        add(
          scope.prefix + i.id,
          (i.name ?? i.kind) + ' · ' + stop.name,
          transform(scope, [i.x, i.y, l.z + i.z + i.height]),
          room,
        )
    }
  }
  return entries
}

// Each candidate shares the eye and clipping volume used by picking. A marker
// may touch its own geometry. Allow a small tolerance at a mounted surface.
export function projectPins(pins, camera, batch, indoor, entries, w, h) {
  const used = []
  for (const t of entries) {
    const q = camera.project(t.point)
    if (!q || q[0] < 46 || q[0] > w - 46 || q[1] < (w < 761 ? 115 : 81) || q[1] > h - 81) continue
    if (indoor && ((q[0] < 208 && q[1] > h - 233) || (q[0] > w - 105 && q[1] > h - 240))) continue
    const d = sub(t.point, camera.eye)
    const hit = intersect(batch, camera.eye, unit(d), indoor, Math.hypot(...d) - 0.035)
    if (hit && hit.element !== t.element && !t.members?.includes(hit.element)) continue
    const radius = Math.min(103, 21 + String(t.title).length * 3.65)
    if (
      q[0] < radius ||
      q[0] > w - radius ||
      used.some(([x, y, r]) => Math.abs(x - q[0]) < radius + r && Math.abs(y - q[1]) < 42)
    )
      continue
    used.push([...q.slice(0, 2), radius])
    const pin = pins.ownerDocument.createElement('button')
    pin.className = t.visit ? 'pin' : 'pin marker'
    pin.textContent = t.title
    pin.dataset[t.visit ? 'room' : 'item'] = t.key ?? t.element
    pin.style.left = q[0] + 'px'
    pin.style.top = q[1] + 'px'
    if (t.fill) pin.style.border = '2px solid ' + t.fill
    pins.append(pin)
  }
}
export function inspector(get, root, onVisit) {
  const detail = get('.detail'),
    content = get('.content')
  let previous
  function close(restore = true) {
    if (detail.hidden) return false
    detail.hidden = true
    content.replaceChildren()
    if (restore) {
      const pin =
        previous?.dataset.item &&
        [...root.querySelectorAll('.pin')].find((p) => p.dataset.item === previous.dataset.item)
      const target = previous?.isConnected && !previous.hidden ? previous : (pin ?? get('.plan'))
      target.focus({ preventScroll: true })
    }
    return true
  }
  get('.close').onclick = () => close()
  function show(t, focus = true) {
    if (detail.hidden) previous = root.activeElement
    content.replaceChildren()
    function append(tag, text) {
      const node = content.ownerDocument.createElement(tag)
      node.textContent = text
      content.append(node)
      return node
    }
    append('strong', t.title)
    if (t.text && !t.title.endsWith(t.text)) append('p', t.text)
    if (t.path) {
      const svg = content.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.setAttribute('viewBox', '0 0 24 24')
      svg.setAttribute('width', '32')
      const path = content.ownerDocument.createElementNS(svg.namespaceURI, 'path')
      path.setAttribute('d', t.path)
      path.setAttribute('fill', t.fill ?? 'currentColor')
      svg.append(path)
      content.append(svg)
    }
    if (t.photo?.src && t.photo.alt) {
      const image = append('img', '')
      image.alt = t.photo.alt
      image.onerror = () => image.replaceWith(image.alt)
      image.src = t.photo.src
    }
    if (t.room)
      append('button', 'Visit room').onclick = () => {
        close()
        onVisit(t.room)
      }
    detail.hidden = false
    if (focus) get('.close').focus({ preventScroll: true })
  }
  return { show, close }
}
