import test from 'node:test'
import assert from 'node:assert/strict'
import { area, rect2, contains } from '../src/engine/polygon.js'
import { block, site, compile } from '../src/engine/geometry.js'
import { unitShell, siteShell } from '../src/tour/tourShell.js'
import { residence } from '../examples/spatial.mjs'

function collect() {
  const boxes = [],
    faces = []
  return {
    boxes,
    faces,
    shape(id, role, mesh, center, rotation) {
      assert.ok(mesh.positions.every(Number.isFinite))
      assert.ok(center.every(Number.isFinite))
      assert.ok(Number.isFinite(rotation))
    },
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
  const frame = shell.boxes.find(
    (p) => p.id === 'home/unit/portal' && p.role === 'oak' && p.center[2] > 2,
  )
  assert.ok(Math.abs(frame.center[2] - frame.size[2] / 2 - 2.08) < 1e-8)
  assert.ok(
    Math.abs(lintel.center[2] - lintel.size[2] / 2 - frame.center[2] - frame.size[2] / 2) < 1e-8,
  )
})

test('Tour exterior applies building placement once, independently of interior origins', () => {
  const site = residence()
  site.buildings[0].rotation = 90
  const shell = collect()
  siteShell(site, shell)
  const {
    volumes: [wing],
  } = compile(site)
  const roof = shell.faces.filter(
    (f) => f.group === 'roof' && f.role === 'roof' && f.id === wing.id + '/roof',
  )
  const points = roof.flatMap((f) => f.points)
  assert.ok(Math.abs(Math.max(...points.map((p) => p[0])) - 10) < 1e-6)
  assert.ok(Math.abs(Math.min(...points.map((p) => p[0])) + 2) < 1e-6)
  assert.ok(points.every((p) => p[2] >= wing.h - 1e-6))
  assert.ok(Math.max(...points.map((p) => p[2])) > wing.h + 2)
  assert.ok(shell.faces.some((f) => f.id.endsWith('/unit/l0-o2') && f.role === 'glass'))
})

test('Linked window cuts the exterior, with explicit facade conflicts reported', () => {
  const d = residence(),
    building = d.buildings[0],
    wing = building.wings[0]
  const shell = collect()
  siteShell(d, shell)
  const wall = shell.faces.filter(
    (f) => f.role === 'plaster' && f.points.every((p) => Math.abs(p[1] - building.y) < 1e-6),
  )
  const covered = (x, z) =>
    wall.some((f) =>
      contains(
        f.points.map((p) => [p[0] - building.x, p[2]]),
        [x, z],
      ),
    )
  assert.ok(wall.length > 0)
  assert.ok(covered(3.75, 0.5))
  assert.ok(!covered(3.75, 1.3))
  const diagnostics = [],
    explicit = collect()
  wing.facadeOpenings = [
    {
      id: 'specified',
      kind: 'window',
      edge: 0,
      floor: 'f0',
      offset: 0.4,
      sill: 1,
      width: 1,
      height: 1,
    },
  ]
  siteShell(d, explicit, { presentation: true, diagnostics })
  assert.ok(diagnostics.some((m) => m.includes('/unit/l0-o2') && m.includes('explicit facade')))
  const panes = explicit.faces.filter((f) => f.role === 'glass' && f.id === 'birch/w0/floor/f0')
  assert.ok(panes.length > 0)
  assert.ok(
    panes
      .flatMap((f) => f.points)
      .every(([x, y, z]) => x > 10.4 && x < 11.4 && y > 12 && z > 1 && z < 2),
  )
})

test('Unspecified glazing is opt-in. Declared equipment retains its roof address.', () => {
  const model = site([block('block', 'rectangle', { floors: 1 })])
  model.buildings[0].wings[0].mounts = [
    { id: 'fan', kind: 'ventilation', x: 2, y: 2, width: 1, depth: 1, height: 0.5 },
  ]
  const sparse = collect(),
    staged = collect(),
    diagnostics = []
  siteShell(model, sparse)
  assert.ok(!sparse.faces.some((f) => f.role === 'glass'))
  assert.ok(sparse.faces.some((f) => f.group === 'roof' && f.id === 'block/w0/mount/fan'))
  siteShell(model, staged, { presentation: true, diagnostics })
  assert.ok(staged.faces.some((f) => f.role === 'glass'))
  assert.ok(diagnostics.some((m) => m.includes('presentation windows')))
  assert.ok(staged.faces.every((f) => !['leaf', 'lawn', 'water'].includes(f.role)))
})

test('Stair landings and return rails align on the transformed host, clear of the stairwell cut', () => {
  const d = residence(),
    shell = collect()
  d.buildings[0].rotation = 90
  siteShell(d, shell)
  const core = 'birch/w0/core/s1'
  const treads = shell.boxes.filter((p) => p.id === core && p.role === 'oak')
  assert.ok(treads.length > 10)
  assert.ok(
    treads.every(
      (t) =>
        t.rotation === 90 &&
        t.center[0] > 4 &&
        t.center[0] < 8 &&
        t.center[1] > 28.55 &&
        t.center[1] < 31.45,
    ),
  )
  const plate = shell.faces.filter((f) => f.id === 'birch/w0/floor/f1' && f.role === 'oak')
  assert.ok(plate.some((f) => contains(f.points, [7.8, 29])))
  assert.ok(!plate.some((f) => contains(f.points, [5, 29])))
  assert.ok(shell.faces.some((f) => f.id === core && f.role === 'wood'))
})

test('Closed or locked portals have a physical door on the same centreline as the clear opening', () => {
  const spaces = ['a', 'b'].map((id, i) => ({ id, kind: 'living', polygon: rect2(i * 4, 0, 4, 4) }))
  const portal = { id: 'passage', a: 'a', b: 'b', start: [4, 1], end: [4, 2] }
  for (const kind of ['door', 'arch', 'sliding', 'balconyDoor']) {
    for (const flags of [{ closed: true }, { locked: true }, { open: false }, { open: true }]) {
      const shell = collect()
      unitShell({ height: 2.9, z: 0, spaces, openings: [{ ...portal, kind, ...flags }] }, '', shell)
      const blocker = shell.boxes.find(
        (p) =>
          p.id === portal.id &&
          p.role === 'wood' &&
          p.center[0] === 4 &&
          p.center[1] === 1.5 &&
          p.size[2] > 2,
      )
      assert.equal(!!blocker, !flags.open)
    }
  }
})
