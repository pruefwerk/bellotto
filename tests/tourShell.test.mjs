import test from 'node:test'
import assert from 'node:assert/strict'
import { area, rect2, contains } from '../src/engine/polygon.js'
import { compile } from '../src/engine/geometry.js'
import { unitShell, siteShell } from '../src/tour/tourShell.js'
import { residence } from '../examples/spatial.mjs'

function collect() {
  const boxes = [],
    faces = []
  return {
    boxes,
    faces,
    box(id, role, center, size, rotation, radius, group) {
      assert.ok(size.every((x) => Number.isFinite(x) && x > 0))
      assert.ok(center.every(Number.isFinite))
      boxes.push({ id, role, center, size, rotation, radius, group })
    },
    face(id, role, points, group) {
      assert.ok(
        points.length >= 3 && points.every((p) => p.length === 3 && p.every(Number.isFinite)),
      )
      faces.push({ id, role, points, group })
    },
  }
}

test('Tour slab and ceiling retain the same shaft in an elevated concave room', () => {
  const shell = collect()
  const polygon = [
    [0, 0],
    [6, 0],
    [6, 2],
    [4, 2],
    [4, 6],
    [0, 6],
  ]
  const room = { id: 'office', kind: 'office', polygon, holes: [rect2(1, 1, 1, 2)] }
  unitShell({ height: 2.7, z: 3.1, spaces: [room], openings: [] }, '', shell)
  const horizontal = shell.faces.filter((f) => f.id === 'office' && Math.abs(area(f.points)) > 1e-8)
  for (const [z, signed] of [
    [3.1, 26],
    [5.8, -26],
  ]) {
    const floor = horizontal.filter((f) => Math.abs(f.points[0][2] - z) < 1e-9)
    assert.equal(
      floor.reduce((sum, f) => sum + area(f.points), 0),
      signed,
    )
    assert.ok(floor.every((f) => !contains(f.points, [1.5, 2]) && !contains(f.points, [5, 4])))
    assert.ok(floor.every((f) => (f.group === 'ceiling') === signed < 0))
  }
})

test('Tour partitions follow opening ownership and leave a single clear doorway', () => {
  const shell = collect()
  const spaces = ['left', 'right'].map((id, i) => ({
    id,
    kind: 'bedroom',
    polygon: rect2(i * 4, 0, 4, 4),
  }))
  const openings = [
    { id: 'portal', kind: 'door', a: 'left', b: 'right', start: [4, 1], end: [4, 2] },
    { id: 'view', kind: 'window', a: 'left', b: null, start: [1, 0], end: [3, 0] },
  ]
  unitShell({ z: 0, height: 3, spaces, openings }, 'home/unit/', shell)
  assert.ok(shell.faces.concat(shell.boxes).every((part) => part.id.startsWith('home/unit/')))
  const glass = shell.faces.filter((f) => f.role === 'glass')
  assert.ok(
    glass.length > 0 && glass.every((f) => f.id === 'home/unit/view' && f.group === 'walls'),
  )
  assert.ok(
    glass.every((f) =>
      f.points.every(([x, y, z]) => x >= 1 && x <= 3 && y === 0 && z >= 0.86 && z <= 2.16),
    ),
  )
  const jambs = shell.boxes.filter(
    (p) => p.id === 'home/unit/portal' && p.role === 'oak' && p.center[2] < 2,
  )
  assert.equal(jambs.length, 2)
  assert.ok(jambs.every((j) => Math.abs(j.center[1] - 1.5) > 0.47))
  const lintel = shell.boxes.find((p) => p.id === 'home/unit/portal' && p.role === 'plaster')
  assert.ok(Math.abs(lintel.center[2] - lintel.size[2] / 2 - 2.08) < 1e-8)
})

test('Tour exterior applies building placement once, independently of interior origins', () => {
  const site = residence()
  site.buildings[0].rotation = 90
  const shell = collect()
  siteShell(site, shell)
  const {
    volumes: [wing],
  } = compile(site)
  const roof = shell.faces.filter((f) => f.group === 'roof' && f.id === wing.id + '/roof')
  const points = roof.flatMap((f) => f.points)
  assert.ok(Math.abs(Math.max(...points.map((p) => p[0])) - 10) < 1e-6)
  assert.ok(Math.abs(Math.min(...points.map((p) => p[0])) + 2) < 1e-6)
  assert.ok(points.every((p) => p[2] >= wing.h - 1e-6))
  assert.ok(Math.max(...points.map((p) => p[2])) > wing.h + 2)
  assert.ok(shell.faces.every((f) => !f.id.includes('/unit/')))
})
