import { regionCells } from '../engine/regions.js'
// Retained local geometry for a unit. The renderer interleaves slabs and
// furniture in document order, then draws shared wall segments once.
import { wallSegments } from './walls.js'
import { fixturePrisms } from './surfaces.js'
import { bounds2 } from '../engine/polygon.js'

const data = new WeakMap()
export function unitData(scene) {
  return data.get(scene)
}
export function registerUnit(scene, info) {
  data.set(scene, info)
  return scene
}

function fixtureKey(r, i) {
  return JSON.stringify([
    r.id,
    i.kind,
    i.x,
    i.y,
    i.z,
    i.width,
    i.depth,
    i.height,
    i.rotation,
    i.parts,
  ])
}
function geometry(i, key) {
  const prisms = []
  fixturePrisms(i, (...args) => prisms.push(args))
  return { key, id: i.id, prisms }
}
function patchParts(doc, previous, local) {
  const levels = new Map(previous),
    counts = { levels: 0, rooms: 0, fixtures: 0, walls: 0 }
  for (const level of doc.levels) {
    const prior = previous.get(level.id)
    counts.rooms += prior.slabs.size
    counts.walls += prior.walls.length
    counts.fixtures += prior.fixtures.size
    if (local.level !== level.id) {
      counts.levels++
      continue
    }
    const old = prior.fixtures.get(local.id)
    const room = level.spaces.find((r) => r.id === local.room)
    const item = room.items.find((i) => i.id === local.id)
    const key = item && fixtureKey(room, item)
    if (item && old?.key === key) {
      counts.levels++
      continue
    }
    if (old) counts.fixtures--
    const fixtures = new Map(prior.fixtures)
    if (item) fixtures.set(item.id, geometry(item, key))
    else fixtures.delete(local.id)
    const order =
      local.action === 'move'
        ? prior.order
        : level.spaces.flatMap((r) => (r.items ?? []).map((i) => i.id))
    levels.set(level.id, { ...prior, fixtures, order })
  }
  return { levels, counts: Object.freeze(counts) }
}
export function prepareParts(doc, previous, local) {
  if (local && previous) return patchParts(doc, previous, local)
  const levels = new Map()
  const counts = { levels: 0, rooms: 0, fixtures: 0, walls: 0 }
  for (const level of doc.levels) {
    const prior = previous?.get(level.id)
    const slabs = new Map(),
      fixtures = new Map(),
      wallByKey = new Map()
    const topology = JSON.stringify([
      level.height,
      level.spaces.map((r) => [r.id, r.polygon, r.holes, r.kind, r.variant, r.rail]),
      level.openings.map((o) => [o.id, o.a, o.b, o.start, o.end, o.kind]),
    ])
    const same = prior?.topology === topology
    const segments = same ? prior.segments : wallSegments(level)
    const walls = segments.map((seg) => {
      const { a, b, room, other, op } = seg
      // Corner extensions depend on the source room's full polygon.
      const key = JSON.stringify([
        a,
        b,
        room.id,
        room.polygon,
        room.kind,
        room.rail,
        room.variant,
        other?.id,
        other?.kind,
        op?.id,
        op?.kind,
        level.height,
      ])
      let wall = prior?.wallByKey.get(key)
      if (wall) counts.walls++
      else wall = { seg, id: 'wall/' + JSON.stringify([room.id, a, b]), element: op?.id ?? room.id }
      wallByKey.set(key, wall)
      return wall
    })
    let unchanged = same
    for (const r of level.spaces) {
      const key = JSON.stringify([r.kind, r.polygon, r.holes])
      const last = prior?.slabs.get(r.id)
      if (last?.key === key) {
        slabs.set(r.id, last)
        counts.rooms++
      } else
        slabs.set(r.id, {
          key,
          id: r.id,
          polygon: r.polygon,
          kind: r.kind,
          cells: r.holes?.length ? regionCells(r) : undefined,
        })
      for (const i of r.items ?? []) {
        const k = fixtureKey(r, i)
        let record = prior?.fixtures.get(i.id)
        if (record?.key === k) counts.fixtures++
        else {
          unchanged = false
          record = geometry(i, k)
        }
        fixtures.set(i.id, record)
      }
    }
    const [x, y, w, d] = bounds2(level.spaces.flatMap((s) => s.polygon))
    const origin = Object.freeze([x + w / 2, y + d / 2, 0])
    if (
      unchanged &&
      prior.fixtures.size === fixtures.size &&
      [...fixtures.keys()].every((k, i) => prior.order[i] === k)
    ) {
      counts.levels++
      levels.set(level.id, prior)
    } else
      levels.set(level.id, {
        origin,
        topology,
        segments,
        walls,
        wallByKey,
        slabs,
        fixtures,
        order: [...fixtures.keys()],
      })
  }
  return { levels, counts: Object.freeze(counts) }
}
