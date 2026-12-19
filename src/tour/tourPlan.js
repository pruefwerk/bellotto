import { createScene, createSpatialIndex } from '../index.js'
import { compile, bounds } from '../engine/geometry.js'
import { spin } from '../engine/polygon.js'
import { center, encompass, orbitPose } from './tourCamera.js'
import { navigation } from './tourPaths.js'
import { roomStops } from './tourStops.js'

export function transform(scope, point, inverse = false) {
  const { origin, angle } = scope
  if (inverse)
    return [...spin([point[0] - origin[0], point[1] - origin[1]], -angle), point[2] - origin[2]]
  const [x, y] = spin(point, angle)
  return [x + origin[0], y + origin[1], point[2] + origin[2]]
}
export const levelOf = (plan, scope) =>
  (scope.apartment ? plan.document.interiors[scope.apartment] : plan.document).levels[scope.index]
export function compileTour(input, options = {}) {
  if (!Number.isSafeInteger(options.revision ?? 0) || (options.revision ?? 0) < 0)
    throw Error('Invalid tour revision')
  if (
    options.overrides !== undefined &&
    (!options.overrides ||
      typeof options.overrides !== 'object' ||
      Array.isArray(options.overrides))
  )
    throw Error('Expected tour overrides keyed by element')
  const raw = typeof input?.document === 'function' ? input.document() : input
  if (!raw || !(raw.version >= 1 && raw.version <= 3)) throw Error('Expected Bellotto model')
  const units = raw.version === 3 ? [raw] : Object.values(raw.interiors ?? {})
  const spaces = units.flatMap((u) => u.levels.flatMap((l) => l.spaces))
  if (
    spaces.length > 1000 ||
    spaces.reduce((n, r) => n + (r.items?.length ?? 0), 0) > 5000 ||
    spaces.reduce(
      (n, r) => n + (r.polygon?.length ?? 0) + (r.holes ?? []).reduce((a, p) => a + p.length, 0),
      0,
    ) > 12000 ||
    spaces.some((r) => (r.items?.length ?? 0) > 500) ||
    units.some((u) => u.levels.some((l) => l.openings?.length > 1200)) ||
    raw.buildings?.length > 250 ||
    raw.features?.length > 2000
  )
    throw RangeError('Tour exceeds geometry budget')
  const scene = createScene(raw),
    document = scene.document(),
    site = document.version === 2
  const stops = [],
    scopes = [],
    diagnostics = [],
    transitions = []
  const body = { bodyRadius: 0.22, eyeHeight: 1.5, headroom: 1.85, near: 0.05 }
  for (const key of Object.keys(body)) {
    const n = options[key] ?? body[key]
    if (!Number.isFinite(n) || n <= 0 || n > 4) throw Error('Invalid ' + key)
    body[key] = n
  }
  if (body.headroom < body.eyeHeight || body.near > 0.15) throw Error('Invalid camera clearance')
  const spatial = site ? createSpatialIndex(document) : null
  function overview(scope, kind, id, name, box = scope.bounds) {
    const pose = orbitPose(box, scope.exterior)
    stops.push({
      kind,
      id,
      name,
      scope: scope.id,
      element: scope.element,
      available: true,
      ...pose,
      focus: center(box),
      bounds: box,
    })
  }
  if (site) {
    const c = compile(document),
      exterior = {
        id: 'site',
        exterior: true,
        name: document.name,
        element: document.id,
        origin: [0, 0, 0],
        angle: 0,
        bounds: encompass([
          ...c.volumes.map((v) => {
            const box = bounds(v)
            box[5] += Math.min(v.d, v.w) * 0.5 * Math.tan((v.a.pitch * Math.PI) / 180)
            return box
          }),
          ...document.features.map((f) => [
            f.x,
            f.y,
            0,
            f.x + f.width,
            f.y + f.depth,
            f.kind === 'tree' ? 1.9 * Math.min(f.width, f.depth) : 0,
          ]),
        ]),
      }
    scopes.push(exterior)
    overview(exterior, 'overview', 'overview', document.name)
    for (const b of document.buildings) {
      const box = encompass(c.volumes.filter((v) => v.owner.id === b.id).map(bounds))
      overview(exterior, 'building', 'building/' + b.id, b.name ?? b.id, box)
      stops.at(-1).element = b.id
    }
    if (!Object.keys(document.interiors ?? {}).length)
      diagnostics.push('Exterior only. No linked apartments.')
  }
  for (const [address, unit] of site
    ? Object.entries(document.interiors ?? {}).sort(([a], [b]) => a.localeCompare(b))
    : [['', document]]) {
    const prefix = address ? address + '/unit/' : ''
    const toWorld = address ? (p) => spatial.unitToWorld(address, p) : (p) => p.slice()
    const toLocal = address ? (p) => spatial.worldToUnit(address, p) : (p) => p.slice()
    const origin = toWorld([0, 0, 0]),
      x = toWorld([1, 0, 0])
    const angle = (Math.atan2(x[1] - origin[1], x[0] - origin[0]) * 180) / Math.PI
    for (const [index, l] of unit.levels.entries()) {
      const box = encompass(l.spaces.flatMap((s) => s.polygon.map((p) => toWorld([...p, l.z]))))
      box[5] += l.height
      const scope = {
        id: prefix + l.id,
        element: prefix + l.id,
        apartment: address,
        level: l.id,
        index,
        prefix,
        exterior: false,
        name: unit.levels.length > 1 ? unit.name + ' · ' + l.name : unit.name,
        origin,
        angle,
        bounds: box,
      }
      scopes.push(scope)
      if (!index) {
        if (!site) overview(scope, 'overview', 'overview', unit.name)
        overview(scope, 'apartment', 'apartment/' + (address || unit.id), unit.name)
      }
      overview(scope, 'floor', 'floor/' + scope.id, l.name)
      const { portals, reachable } = navigation(l, body)
      const rooms = roomStops(l, prefix, toWorld, {
        ...body,
        reachable,
        toLocal,
        overrides: options.overrides ?? {},
      })
      const counts = new Map()
      for (const stop of rooms) counts.set(stop.name, (counts.get(stop.name) ?? 0) + 1)
      const duplicates = new Map()
      for (const stop of rooms) {
        if (counts.get(stop.name) > 1) {
          const n = (duplicates.get(stop.name) ?? 0) + 1
          duplicates.set(stop.name, n)
          stop.name += ' ' + n
        }
        stops.push({ ...stop, scope: scope.id })
        if (!stop.available) diagnostics.push(stop.id + ': ' + stop.reason)
      }
      for (const door of l.openings.filter((o) => o.b)) {
        const portal = portals.find((p) => p.id === door.id)
        const clear =
          !!portal?.clear && !!(spatial ?? scene).route(prefix + door.a, prefix + door.b)
        transitions.push({
          from: prefix + door.a,
          to: prefix + door.b,
          opening: prefix + door.id,
          type: clear ? 'portal' : 'direct',
          clear,
          ...(!clear ? { reason: portal?.reason ?? 'No passable connection' } : {}),
        })
      }
    }
    for (const link of unit.links ?? []) {
      transitions.push({
        from: prefix + link.a,
        to: prefix + link.b,
        type: 'transfer',
        clear: false,
        reason: 'Explicit floor transfer required',
      })
    }
    if (unit.levels.length > 1) {
      diagnostics.push(
        (address || unit.name) +
          ' uses explicit floor transfers. ' +
          (unit.links.length ? 'Stair clearance is unverified.' : 'No vertical link.'),
      )
    }
  }
  for (const id of Object.keys(options.overrides ?? {}))
    if (!stops.some((s) => s.kind === 'room' && s.id === id))
      throw Error('Unknown tour override ' + id)
  if (!stops.some((s) => s.kind === 'room' && s.available) && !site)
    diagnostics.push('No accessible eye-level stops.')
  if (spaces.length && spaces.every((s) => !s.items?.length))
    diagnostics.push('Unfurnished interior. Views use openings and available floor space.')
  const first = options.apartment
    ? stops.find((s) => s.kind === 'apartment' && s.id === 'apartment/' + options.apartment)
    : stops[0]
  if (!first) throw Error('Unknown apartment')
  return {
    version: 1,
    presentation: options.presentation === true,
    kind: 'bellotto-tour',
    source: document.id,
    overrides: structuredClone(options.overrides ?? {}),
    revision: options.revision ?? 0,
    frame: 'world-z-up-metres',
    document,
    body,
    stops,
    scopes,
    initial: first.id,
    transitions,
    diagnostics,
    modes: [
      'overview',
      'plan',
      ...(stops.some((s) => s.kind === 'room' && s.available) ? ['visit', 'walk'] : []),
    ],
  }
}

// Regenerate the serializable record at the boundary. This also handles a
// plan loaded from disk and prevents an edited pose bypassing clearance.
export function readPlan(input, options) {
  if (input?.kind !== 'bellotto-tour') return compileTour(input, options)
  const apartment = input.initial?.startsWith('apartment/') ? input.initial.slice(10) : undefined
  const plan = compileTour(input.document, {
    ...input.body,
    presentation: input.presentation,
    apartment,
    revision: input.revision,
    overrides: input.overrides,
  })
  if (JSON.stringify(plan) !== JSON.stringify(input)) throw Error('Invalid or stale tour plan')
  return plan
}
