import { check, color, label, valid } from '../engine/geometry.js'

function validate(patches) {
  check(Array.isArray(patches), 'Expected marker patches')
  const seen = new Set()
  for (const p of patches) {
    check(
      p &&
        typeof p === 'object' &&
        Object.hasOwn(p, 'attachment') &&
        valid(p.attachment) &&
        Object.keys(p).every((k) => ['attachment', 'fill', 'text', 'path'].includes(k)),
      'Invalid marker patch',
    )
    check(!seen.has(p.attachment), 'Duplicate marker patch')
    seen.add(p.attachment)
    if (Object.hasOwn(p, 'fill')) check(color(p.fill), 'Invalid marker fill')
    if (Object.hasOwn(p, 'text')) check(p.text === '' || label(p.text), 'Invalid marker text')
    if (Object.hasOwn(p, 'path'))
      check(
        typeof p.path === 'string' && /^[MLHVCSQTAZmlhvcsqtaz0-9., +\-]+$/.test(p.path),
        'Invalid marker path',
      )
  }
}

// A fixed site registry bounds retained presentation state. The channel owns
// no geometry, DOM, network transport or device lifecycle.
export function createMarkerChannel(source) {
  const site = typeof source?.document === 'function' ? source.document() : source
  check(site?.version === 2 && Array.isArray(site.attachments), 'Expected a site document or scene')
  const objects = new Map(),
    values = new Map(),
    targets = new Map()
  for (const { id, object } of site.attachments) {
    check(valid(id) && label(object) && !objects.has(id), 'Invalid or duplicate site attachment')
    objects.set(id, object)
  }
  let subscribers = 0,
    revision = 0,
    delivering = false,
    disposed = false
  function alive() {
    check(!disposed, 'Marker channel disposed')
  }
  function subscribe(ids, receive) {
    alive()
    check(
      Array.isArray(ids) && ids.every((id) => objects.has(id)) && typeof receive === 'function',
      'Invalid marker subscription',
    )
    const keys = new Set(ids),
      sub = { receive, active: true }
    for (const key of keys) {
      if (!targets.has(key)) targets.set(key, new Set())
      targets.get(key).add(sub)
    }
    subscribers++
    return () => {
      if (!sub.active || disposed) return
      sub.active = false
      subscribers--
      for (const key of keys) {
        const set = targets.get(key)
        set.delete(sub)
        if (!set.size) targets.delete(key)
      }
    }
  }
  function patchMarkers(patches) {
    alive()
    check(!delivering, 'Cannot publish recursively')
    validate(patches)
    const changes = []
    for (const p of patches) {
      const id = p.attachment
      check(objects.has(id), 'Unknown site attachment ' + id)
      const old = values.get(id)
      if (Object.keys(p).some((k) => k !== 'attachment' && p[k] !== old?.[k]))
        changes.push(Object.freeze({ ...old, ...p }))
    }
    if (!changes.length) return
    revision++
    const deliveries = new Map()
    for (const item of changes) {
      values.set(item.attachment, item)
      for (const sub of targets.get(item.attachment) ?? []) {
        if (!deliveries.has(sub)) deliveries.set(sub, [])
        deliveries.get(sub).push(item)
      }
    }
    const errors = []
    delivering = true
    try {
      for (const [sub, batch] of deliveries)
        if (sub.active && !disposed) {
          try {
            sub.receive(batch)
          } catch (error) {
            errors.push(error)
          }
        }
    } finally {
      delivering = false
    }
    if (errors.length)
      throw new AggregateError(errors, 'Marker data committed, subscriber delivery failed')
  }
  return Object.freeze({
    patchMarkers,
    subscribe,
    matches: (id, object) => !disposed && objects.get(id) === object && objects.has(id),
    get: (id) => values.get(id),
    stats: () => ({ revision, subscribers, retained: values.size, disposed }),
    destroy() {
      disposed = true
      subscribers = 0
      targets.clear()
      objects.clear()
      values.clear()
    },
  })
}

// Join on site ownership, never on a coincident apartment-local string.
// Local aliases are stable within the lifetime of the mounted scene.
export function markerBinding(channel, doc, apply) {
  const toSite = new Map(),
    toLocal = new Map()
  for (const a of doc.attachments) {
    const key = doc.version === 2 ? a.id : a.siteAttachmentId
    if (key === undefined) continue
    check(
      channel.matches(key, a.object) && !toLocal.has(key),
      'Marker channel does not match attachment ' + key,
    )
    toSite.set(a.id, key)
    toLocal.set(key, a.id)
  }
  let items,
    index,
    unsubscribe,
    closed = false
  function merge(o, p) {
    if (!p) return o
    const next = { ...o }
    if (p.fill !== undefined) next.fill = p.fill
    if (p.text !== undefined) next.text = p.text
    if (p.path !== undefined && o.type === 'icon') next.path = p.path
    return next
  }
  function prepare(overlays) {
    const keys = new Map(),
      next = structuredClone(overlays ?? doc.overlays ?? [])
    for (const [i, o] of next.entries())
      if (o.attachment !== undefined) {
        if (!keys.has(o.attachment)) keys.set(o.attachment, [])
        keys.get(o.attachment).push(i)
        const id = toSite.get(o.attachment)
        if (id !== undefined) next[i] = merge(o, channel.get(id))
      }
    return {
      items: next,
      commit() {
        items = next
        index = keys
      },
    }
  }
  function receive(batch) {
    if (closed) return
    const edits = [],
      patches = []
    let full = false
    for (const p of batch) {
      const id = toLocal.get(p.attachment),
        indices = index.get(id)
      if (!indices) continue
      if (indices.length > 1) full = true
      for (const i of indices) {
        const item = merge(items[i], p)
        edits.push([i, item])
        const patch = { attachment: id }
        if (p.fill !== undefined) patch.fill = p.fill
        if (p.text !== undefined) patch.text = p.text
        if (p.path !== undefined && item.type === 'icon') patch.path = p.path
        patches.push(patch)
      }
    }
    if (!edits.length) return
    if (full) {
      const next = items.slice()
      for (const [i, o] of edits) next[i] = o
      apply(null, next)
    } else apply(patches)
    for (const [i, o] of edits) items[i] = o
  }
  function publish(batch) {
    check(!closed, 'Viewer disposed')
    validate(batch)
    const shared = [],
      local = []
    for (const p of batch) {
      const positions = index.get(p.attachment)
      check(positions?.length, 'Unknown marker ' + p.attachment)
      if (p.path !== undefined)
        check(
          positions.some((i) => items[i].type === 'icon'),
          'Only icons accept path changes',
        )
      if (toSite.has(p.attachment)) shared.push({ ...p, attachment: toSite.get(p.attachment) })
      else {
        check(positions.length === 1, 'Ambiguous local marker')
        local.push(p)
      }
    }
    if (shared.length) channel.patchMarkers(shared)
    if (local.length) {
      apply(local)
      for (const p of local) {
        const [i] = index.get(p.attachment)
        items[i] = merge(items[i], p)
      }
    }
  }
  return {
    prepare,
    publish,
    start() {
      if (toLocal.size) unsubscribe = channel.subscribe([...toLocal.keys()], receive)
    },
    close() {
      closed = true
      unsubscribe?.()
    },
  }
}
