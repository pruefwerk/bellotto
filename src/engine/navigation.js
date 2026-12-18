import { wallSegments } from '../renderers/walls.js'
import { spin } from './polygon.js'
// Connectivity follows declared doors, storey stops and explicit passages.
// Proximity alone never joins rooms or separate buildings.
export function navigation(c) {
  const graph = new Map()
  function add(a, b) {
    for (const [x, y] of [
      [a, b],
      [b, a],
    ]) {
      if (!graph.has(x)) graph.set(x, new Set())
      graph.get(x).add(y)
    }
  }
  for (const v of c.volumes) {
    const floor = (i) =>
      v.id + '/' + (i < 0 ? 'basement' + (i === -1 ? '' : -i) : 'floor/' + v.model.floors[i].id)
    for (const core of v.a.cores ?? [])
      if (core.kind !== 'shaft') {
        for (let i = core.from; i <= core.to; i++) add(v.id + '/core/' + core.id, floor(i))
      }
    for (const link of v.links) {
      const u = c.doc.interiors[link.id],
        base = link.id + '/unit/'
      for (const op of u.levels[link.j].openings) {
        if (op.b && !['divider', 'window', 'skylight'].includes(op.kind))
          add(base + op.a, base + op.b)
        else if (!op.b && op.kind === 'entrance') add(base + op.a, floor(link.at))
      }
      if (!link.j) for (const edge of u.links) add(base + edge.a, base + edge.b)
    }
  }
  for (const { from, to } of c.doc.passages ?? []) add(from, to)
  return (a, b, { exclude = [] } = {}) => {
    c.get(a)
    c.get(b)
    const blocked = new Set(exclude)
    if (blocked.has(a) || blocked.has(b)) return null
    const queue = [a],
      parent = new Map([[a, null]])
    for (const id of queue) {
      if (id === b) {
        const path = []
        for (let p = id; p !== null; p = parent.get(p)) path.push(p)
        return path.reverse()
      }
      for (const n of graph.get(id) ?? [])
        if (!parent.has(n) && !blocked.has(n)) {
          parent.set(n, id)
          queue.push(n)
        }
    }
    return null
  }
}
export function linkedWalls(c) {
  const walls = []
  for (const v of c.volumes)
    for (const { id, j, t } of v.links) {
      const l = c.doc.interiors[id].levels[j],
        base = id + '/unit/'
      const world = (p) => {
        const [x, y] = spin(p, t.rotation),
          [a, b] = spin([x + t.x + v.x, y + t.y + v.y], v.owner.rotation)
        return [a + v.owner.x, b + v.owner.y]
      }
      for (const { a, b, op, room } of wallSegments(l)) {
        if (room.kind === 'balcony') continue
        const e = c.get(base + room.id)
        function part(z, h) {
          if (h > z) walls.push({ id: e.id, a: world(a), b: world(b), min: e.z + z, max: e.z + h })
        }
        if (!op || op.kind === 'divider') part(0, l.height)
        else {
          const win = ['window', 'skylight'].includes(op.kind)
          if (win) part(0, Math.min(l.height, 0.86))
          part(win || op.kind === 'balconyDoor' ? 2.16 : 2.08, l.height)
        }
      }
    }
  return walls
}
