// Occupied slots have addresses. Their tenants have separate, persistent keys.
// Legacy documents initially derive that key from the first occupied slot.
export function directoryOfUnits(doc) {
  const keys = new Map(),
    addresses = new Map()
  for (const [path, d] of Object.entries(doc.interiors ?? {})) {
    const uid = d.identity ?? path
    if (
      typeof uid !== 'string' ||
      uid.length > 512 ||
      !/^([A-Za-z][\w-]{0,62})(\/[A-Za-z][\w-]{0,62})*$/.test(uid) ||
      keys.has(uid)
    )
      throw Error('Invalid or duplicate apartment identity')
    keys.set(uid, path)
    addresses.set(path, uid)
  }
  function handle(id) {
    const root = id.split('/').slice(0, 6).join('/')
    const uid = addresses.get(root)
    const suffix = id.slice(root.length)
    return uid && (!suffix || /^\/(unit|attachment)\//.test(suffix))
      ? '@' + encodeURIComponent(uid) + suffix
      : id
  }
  function address(token) {
    if (!token.startsWith('@')) return token
    const i = token.indexOf('/'),
      root = keys.get(decodeURIComponent(token.slice(1, i < 0 ? undefined : i)))
    return root === undefined ? null : root + (i < 0 ? '' : token.slice(i))
  }
  return { handle, address }
}
export function moveInterior(d, from, to, placement) {
  const unit = d.interiors?.[from]
  if (
    !unit ||
    Object.hasOwn(d.interiors, to) ||
    !/^([A-Za-z][\w-]*\/){2}floor\/[A-Za-z][\w-]*\/apartment\/[A-Za-z][\w-]*$/.test(to)
  )
    throw Error('Expected linked source and vacant destination')
  unit.identity ??= from
  d.interiors[to] = unit
  delete d.interiors[from]
  const t = placement ?? d.placements?.[from]
  if (t) (d.placements ??= {})[to] = structuredClone(t)
  if (d.placements) delete d.placements[from]
  const replace = (id) =>
    id === from || id.startsWith(from + '/unit/') ? to + id.slice(from.length) : id
  for (const a of d.attachments) a.anchor.element = replace(a.anchor.element)
  for (const o of d.overlays) if (o.element) o.element = replace(o.element)
  for (const p of d.passages ?? []) {
    p.from = replace(p.from)
    p.to = replace(p.to)
  }
}
