import { markerBinding } from '../annotations/markerChannel.js'
import { createScene } from '../index.js'
import { transform } from './tourPlan.js'

// Resolve once per snapshot. Site addresses are already in world space.
// Native unit markers keep their own namespace, even if an inherited marker
// with the same spelling is mounted alongside them.
function locations(plan) {
  const doc = plan.document
  const scene = createScene(doc)
  const parents = new Map(scene.elements().map((e) => [e.id, e.parent]))
  const floors = new Set(plan.scopes.filter((s) => !s.exterior).map((s) => s.id))
  const rooms = new Set(plan.stops.filter((s) => s.kind === 'room').map((s) => s.id))
  const byScope = new Map()
  function register(a, unit, owner) {
    const attachment = owner ? owner.apartment + '/attachment/' + a.id : a.id
    const element = owner ? owner.prefix + a.anchor.element : a.anchor.element
    let floor, room
    for (let id = element; id; id = parents.get(id)) {
      if (rooms.has(id)) room = id
      if (floors.has(id)) {
        floor = id
        break
      }
    }
    const key = floor ?? owner?.id ?? plan.scopes[0].id
    const { position } = unit.resolve(a.anchor)
    const point = owner ? transform(owner, position) : position
    if (!byScope.has(key)) byScope.set(key, [])
    byScope.get(key).push({ attachment, element, room, point, object: a.object })
  }
  for (const a of doc.attachments) register(a, scene)
  for (const scope of plan.scopes) {
    if (!scope.apartment || scope.index !== 0) continue
    const raw = scene.openApartment(scope.apartment, { inherit: false })
    for (const a of doc.interiors[scope.apartment].attachments) register(a, raw, scope)
  }
  return byScope
}

export function tourMarkers(plan, channel, onUpdate = () => {}) {
  const doc = plan.document
  const items = (doc.overlays ?? []).filter((o) => o.attachment)
  // A channel can supply the first presentation for a bare attachment.
  // Never synthesize a replacement for an explicitly hidden presentation.
  const presented = new Set(items.map((o) => o.attachment))
  if (channel)
    for (const a of doc.attachments)
      if ((doc.version === 2 || a.siteAttachmentId !== undefined) && !presented.has(a.id))
        items.push({ type: 'badge', attachment: a.id })
  for (const [address, unit] of Object.entries(doc.interiors ?? {}))
    for (const o of unit.overlays ?? [])
      if (o.attachment) items.push({ ...o, attachment: address + '/attachment/' + o.attachment })
  const anchors = items.length ? locations(plan) : new Map()
  const display = new Map()
  function replace(overlays) {
    display.clear()
    for (const o of overlays) {
      const current = display.get(o.attachment)
      if (!o.hidden && (!current || (o.priority ?? 0) > (current.priority ?? 0)))
        display.set(o.attachment, o)
    }
  }
  const link =
    channel &&
    markerBinding(channel, doc, (patches, overlays) => {
      if (overlays) replace(overlays)
      else
        for (const p of patches) {
          const o = display.get(p.attachment)
          if (o) display.set(p.attachment, { ...o, ...p })
        }
      onUpdate()
    })
  function hydrate() {
    const snapshot = link?.prepare(items)
    snapshot?.commit()
    replace(snapshot?.items ?? items)
  }
  hydrate()
  let started = false,
    closed = false
  return {
    start() {
      if (started || closed) return
      if (link) {
        hydrate()
        link.start()
      }
      started = true
    },
    close() {
      if (closed) return
      closed = true
      link?.close()
    },
    list(scope) {
      const entries = []
      for (const { attachment, element, room, point, object } of anchors.get(scope.id) ?? []) {
        const overlay = display.get(attachment)
        if (!overlay) continue
        const { text, fill, path } = overlay
        entries.push({
          attachment,
          element,
          room,
          point: point.slice(),
          annotated: true,
          title: text ? object + ' · ' + text : object,
          text,
          fill,
          path: overlay.type === 'icon' ? path : undefined,
        })
      }
      return entries
    },
  }
}
