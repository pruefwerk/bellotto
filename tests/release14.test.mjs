import test from 'node:test'
import assert from 'node:assert/strict'
import * as a from '../src/index.js'
import { area, rect2, contains } from '../src/engine/polygon.js'
import { wallSegments } from '../src/renderers/walls.js'
import * as engine from '../src/engine/engine.js'
function near(x, y, tol = 1e-7) {
  assert.ok(Math.abs(x - y) < tol, x + ' != ' + y)
}
const circle = a.circleProfile([5, 5], 2)
const notch = [
  [8, 1],
  [10, 1],
  [10, 5],
  [9, 5],
  [9, 2],
  [8, 2],
]
const region = { polygon: rect2(0, 0, 12, 10), holes: [circle, notch] }
function apartment(r = region) {
  const { outer, holes } = a.regionGeometry(r)
  return a.importPlan({
    type: 'FeatureCollection',
    features: [
      {
        properties: { id: 'hall', profile: r.profile, holeProfiles: r.holes },
        geometry: { type: 'Polygon', coordinates: [outer, ...holes] },
      },
    ],
  })
}
function linked(u) {
  const b = a.block('host', 'rectangle', { floors: 1 }),
    w = b.wings[0]
  w.width = 20
  w.depth = 14
  w.model.floors[0].rooms[0].apartment = 'a'
  const d = a.site([b], 'Linked')
  d.interiors = { 'host/w0/floor/f0/apartment/a': u }
  return d
}
test('native arc metrics, orientation, sagitta bound and exact membership', () => {
  const g = a.profileGeometry(circle, 0.05)
  near(g.area, 4 * Math.PI)
  near(g.length, 4 * Math.PI)
  assert.ok(a.profileGeometry(circle, 0.001).polygon.length > g.polygon.length)
  for (const [i, p] of g.polygon.entries()) {
    const q = g.polygon[(i + 1) % g.polygon.length]
    assert.ok(2 - Math.hypot((p[0] + q[0]) / 2 - 5, (p[1] + q[1]) / 2 - 5) <= 0.05)
  }
  for (let i = 0; i < 720; i++) {
    const t = (i * Math.PI) / 360
    for (const d of [1.999999, 2.000001]) {
      assert.equal(a.profileContains(circle, [5 + d * Math.cos(t), 5 + d * Math.sin(t)]), d < 2)
    }
  }
  const s = a.wallSurface(circle, 0, 0.5, 0.75, 4)
  near(s.point[0], 5 + Math.SQRT2)
  near(s.point[2], 3)
  near(s.normal[1], Math.SQRT1_2)
  near(s.area, 4 * Math.PI)
  assert.throws(() => a.profileGeometry(circle, 1e-14), /budget/)
})
test('major arc and negative direction retain analytic area', () => {
  const p = {
    points: [
      [1, 0],
      [0, -1],
    ],
    bulges: [Math.tan((3 * Math.PI) / 8), 0],
  }
  const g = a.profileGeometry(p)
  near(g.area, (3 * Math.PI) / 4 + 0.5)
  near(
    a.profileGeometry({ ...p, points: p.points.slice().reverse(), bulges: p.bulges.map((v) => -v) })
      .signedArea,
    -g.area,
  )
})
test('circular and concave holes give the same partition under reversed winding', () => {
  const g = a.regionGeometry(region)
  near(g.netArea, 115 - Math.PI * 4)
  near(
    g.cells.reduce((n, p) => n + area(p), 0),
    120 - g.holes.reduce((n, p) => n + area(p), 0),
  )
  near(
    a.regionGeometry({
      polygon: region.polygon.slice().reverse(),
      holes: [notch.slice().reverse(), circle],
    }).netArea,
    g.netArea,
  )
  for (let x = 0.137; x < 12; x += 0.29)
    for (let y = 0.251; y < 10; y += 0.37) {
      const pt = [x, y]
      assert.equal(
        g.cells.filter((p) => contains(p, pt)).length,
        Number(!g.holes.some((p) => contains(p, pt))),
      )
    }
})
test('strict validity includes true tangent arcs between tessellation vertices', () => {
  const o = region.polygon
  for (const h of [
    [rect2(0, 1, 1, 1)],
    [rect2(20, 1, 1, 1)],
    [circle, rect2(5, 5, 0.5, 0.5)],
    [circle, notch, notch],
  ]) {
    assert.throws(() => a.regionGeometry({ polygon: o, holes: h }))
  }
  const t = 0.43
  const other = a.circleProfile([5 + 3 * Math.cos(t), 5 + 3 * Math.sin(t)], 1)
  assert.throws(() => a.regionGeometry({ polygon: o, holes: [circle, other] }), /touching/)
  assert.throws(() =>
    a.regionGeometry({
      polygon: o,
      holes: [
        [
          [1, 1],
          [3, 3],
          [1, 3],
          [3, 1],
        ],
      ],
    }),
  )
})
test('floor picking and anchors exclude holes, wall anchors follow analytic arc normals', () => {
  const u = apartment(),
    s = a.unitScene(u),
    p = s.project({ view: 'floor' })
  assert.match(p.svg, /fill-rule="evenodd"/)
  assert.match(p.svg, /A144/)
  const origin = p.point({ element: 'hall', mode: 'local', x: 0, y: 0, z: 0 })
  assert.equal(p.hit(origin[0] + 5 * 72, origin[1] + 5 * 72), null)
  assert.equal(p.hit(origin[0] + 2 * 72, origin[1] + 5 * 72).element, 'hall')
  assert.throws(() => s.resolve({ element: 'hall', mode: 'local', x: 5, y: 5, z: 0 }))
  const q = s.resolve({
    element: 'hall',
    mode: 'wall',
    loop: 1,
    edge: 0,
    u: 0.5,
    v: 0.5,
    offset: 0.25,
  }).position
  near(q[0], 5 + 1.75 * Math.SQRT1_2)
  near(q[2], 1.4)
  assert.throws(() => s.resolve({ element: 'hall', mode: 'wall', loop: 4, edge: 0, u: 0, v: 0.5 }))
  assert.throws(
    () => a.edit(u, { id: 'hall', action: 'place', item: a.fixture('chair', 'seat', 5, 5) }),
    /Outside room/,
  )
})
test('shared inner walls admit a separate room, a door and a route', () => {
  const u = apartment({ polygon: region.polygon, holes: [rect2(2, 2, 3, 3)] }),
    l = u.levels[0]
  l.spaces.push({ id: 'store', kind: 'empty', polygon: rect2(2, 2, 3, 3), items: [] })
  l.openings.push({
    id: 'door',
    a: 'hall',
    b: 'store',
    kind: 'door',
    start: [2.5, 2],
    end: [3.4, 2],
  })
  const s = a.inspect(u)
  near(s.area, 120)
  assert.deepEqual(s.route('store', 'hall'), ['store', 'hall'])
  assert.equal(wallSegments(l).filter((w) => w.op).length, 1)
  l.spaces[1].polygon = rect2(2, 2, 3.2, 3)
  assert.throws(() => a.inspect(u), /overlap/)
})
test('region edits keep the prior document immutable and round trip holes through exchange', () => {
  const u = apartment({ polygon: region.polygon }),
    old = structuredClone(u),
    v = a.edit(u, { action: 'region', id: 'hall', holes: region.holes })
  assert.deepEqual(old, u)
  assert.throws(() => a.edit(v, { action: 'region', id: 'hall', holes: [rect2(-1, 0, 2, 2)] }))
  const expected = a.inspect(v).area
  for (const copy of [
    a.importPlan(a.interchange(v)),
    a.readDXF(a.writeDXF(v), { nativeCurves: true }),
    a.transformPlan(v, { rotation: 31, mirror: true }),
  ]) {
    near(a.inspect(copy).area, expected)
    assert.equal(copy.levels[0].spaces[0].holes[0].bulges.length, 4)
  }
})
test('DXF ARC with reversed LINE chain retains native semicircle', () => {
  const text = [
    0,
    'SECTION',
    2,
    'ENTITIES',
    0,
    'ARC',
    8,
    'empty__arc',
    10,
    0,
    20,
    0,
    40,
    4,
    50,
    0,
    51,
    180,
    0,
    'LINE',
    8,
    'empty__arc',
    10,
    4,
    20,
    0,
    11,
    -4,
    21,
    0,
    0,
    'ENDSEC',
    0,
    'EOF',
  ].join('\n')
  const u = a.readDXF(text, { scale: 1, nativeCurves: true })
  near(a.inspect(u).area, 8 * Math.PI)
  assert.equal(u.levels[0].spaces[0].profile.points.length, 2)
})
test('curved room labels, moved control points, linked and standalone projections', () => {
  const u = apartment({ profile: a.circleProfile([5, 5], 5), holes: [circle] })
  const next = a.moveCorner(u, 'l0', 'hall', 0, [10.4, 5])
  assert.equal(next.levels[0].spaces[0].profile.points[0][0], 10.4)
  const s = a.createScene(linked(u)),
    p = s.project({ view: 'floor' })
  assert.match(p.svg, /fill-rule="evenodd"/)
  const loc = s.resolve({
    element: 'host/w0/floor/f0/apartment/a/unit/hall',
    mode: 'wall',
    edge: 0,
    u: 0.25,
    v: 0.5,
  })
  assert.ok(loc.position.every(Number.isFinite))
  for (const scene of [s, a.unitScene(u)]) {
    const old = scene.project({ view: 'apartment', walls: 'low' })
    const result = scene.project({ view: 'apartment', walls: 'low', hiddenSurfaces: true })
    assert.ok(result.visibilityStats.hidden > 0)
    assert.notEqual(result.svg, old.svg)
    assert.equal(scene.project({ view: 'apartment', walls: 'low' }).svg, old.svg)
  }
})
test('watertight extrusion of a concave outer ring with two voids', () => {
  const r = {
    polygon: [
      [0, 0],
      [11, 0],
      [11, 4],
      [8, 4],
      [8, 9],
      [0, 9],
    ],
    holes: [rect2(1, 1, 3, 2), rect2(4, 4, 2, 3)],
  }
  const f = a.extrudeRegion(r, 2.5, -4),
    v = a.inspectSolid(f)
  assert.ok(v.closed)
  near(v.volume, (99 - 15 - 6 - 6) * 2.5)
  const solid = a.inspectSolid(a.extrudeRegion(region, 2))
  assert.ok(solid.closed)
  near(solid.volume, 2 * (115 - 4 * Math.PI), 0.12)
})
const dome = { kind: 'dome', center: [6, 5, 4], radius: 4, height: 3, tolerance: 0.05 }
const box = { kind: 'extrude', region: { polygon: region.polygon }, height: 4 }
const rod = { kind: 'cylinder', center: [6, 5, -1], radius: 1.75, height: 9 }
test('surface normals, seam continuity and convergence to analytic volumes', () => {
  for (const spec of [
    dome,
    rod,
    { ...rod, kind: 'frustum', topRadius: 0 },
    { ...rod, kind: 'frustum', topRadius: 3 },
  ]) {
    const p = a.revolutionSurface(spec, 0, 0.6)
    assert.deepEqual(p, a.revolutionSurface(spec, 1, 0.6))
    near(Math.hypot(...p.normal), 1)
    assert.equal(a.inspectSolid(a.revolveSolid(spec)).closed, true)
  }
  const volume = (t) => a.inspectSolid(a.revolveSolid({ ...dome, tolerance: t })).volume
  const exact = (2 * Math.PI * 4 ** 2 * 3) / 3
  assert.ok(Math.abs(volume(0.015) - exact) < Math.abs(volume(0.15) - exact))
  assert.throws(() => a.revolveSolid({ ...dome, tolerance: 1e-15 }), /budget/)
})
test('nested booleans conserve volume across intersection and through-cut', () => {
  const mass = { kind: 'union', operands: [box, dome] }
  const cut = a.evaluateSolid({ kind: 'subtract', operands: [mass, rod] })
  const kept = a.evaluateSolid({ kind: 'intersect', operands: [mass, rod] })
  assert.ok(cut.report.closed && kept.report.closed)
  assert.equal(cut.operations.length, 5)
  near(cut.report.volume + kept.report.volume, a.evaluateSolid(mass).report.volume, 1e-4)
})
test('multi-operand expressions handle empty results and disjoint rotated solids', () => {
  const far = {
    kind: 'transform',
    input: box,
    translation: [60, 0, 0],
    rotation: [30, 0, 22],
    scale: [1, 2, 3],
  }
  assert.equal(a.evaluateSolid({ kind: 'intersect', operands: [box, far] }).report, null)
  near(a.evaluateSolid({ kind: 'xor', operands: [box, far] }).report.volume, 480 * 7)
  near(
    a.evaluateSolid({ kind: 'union', operands: [box, far, { ...far, translation: [120, 0, 0] }] })
      .report.volume,
    480 * 13,
  )
  const cycle = { kind: 'transform' }
  cycle.input = cycle
  assert.throws(() => a.evaluateSolid(cycle), /excessive/)
  assert.throws(() => a.evaluateSolid({ ...far, scale: [0, 1, 1] }), /transform/)
})
test('crossing planes produce complementary opaque regions, including coplanar ties', () => {
  const ramp = (id, f) => ({ id, p: rect2(0, 0, 4, 4).map(([x, y]) => [x, y, f(x, y)]) })
  const a1 = ramp(1, (x) => x),
    b = ramp(2, (x) => 4 - x)
  const result = a.visibleFragments([a1, b], { view: 'plan' })
  assert.equal(result.fragments.length, 2)
  for (const f of result.fragments) near(Math.abs(area(f.screen)), 8)
  const tie = a.visibleFragments([a1, { ...a1, id: 3 }], { view: 'plan' })
  assert.deepEqual(
    tie.fragments.map((f) => f.id),
    [3],
  )
  const glass = a.visibleFragments([a1, { ...a1, id: 3, opacity: 0.5 }], { view: 'plan' })
  assert.equal(glass.fragments.length, 2)
  assert.throws(() => a.visibleFragments([a1, b], { view: 'plan', maxTests: 1 }), /budget/)
})
test('independent depth oracle over 4800 rays through intersecting polygons', () => {
  const planes = [
    [1, 0.7, 1],
    [-0.3, 1, 3],
    [0.2, -0.8, 7],
    [-0.95, -0.2, 8],
    [0.15, 0.22, 4],
  ]
  const depth = (i, x, y) => planes[i][0] * x + planes[i][1] * y + planes[i][2]
  const faces = planes.map((_, i) => ({
    id: i,
    p: rect2(i * 0.4, i % 2, 9 - i * 0.5, 7).map(([x, y]) => [x, y, depth(i, x, y)]),
  }))
  const { fragments } = a.visibleFragments(faces, { view: 'plan' })
  for (let i = 0; i < 80; i++)
    for (let j = 0; j < 60; j++) {
      const x = ((i + 0.1234) * 9) / 80,
        y = ((j + 0.6789) * 8) / 60
      const front = faces
        .filter((f) => x > f.p[0][0] && y > f.p[0][1] && x < f.p[2][0] && y < f.p[2][1])
        .sort((a, b) => depth(b.id, x, y) - depth(a.id, x, y))[0]
      assert.deepEqual(
        fragments.filter((f) => contains(f.screen, [x, y])).map((f) => f.id),
        front ? [front.id] : [],
      )
    }
})
test('rotated and section views remove covered faces and maintain source coordinates', () => {
  const faces = [0, 1].map((y) => ({
    id: y,
    p: [
      [0, y, 0],
      [2, y, 0],
      [2, y, 2],
      [0, y, 2],
    ],
  }))
  const front = a.visibleFragments(faces, { view: 'section' })
  assert.equal(front.fragments[0].id, 1)
  assert.equal(front.stats.hidden, 1)
  const back = a.visibleFragments(faces, { rotation: 180, view: 'section' })
  assert.equal(back.fragments[0].id, 0)
  const r = a.visibleFragments(
    a.extrudeRegion({ polygon: rect2(0, 0, 3, 4) }, 2).map((p, id) => ({ p, id })),
    { rotation: 39 },
  )
  assert.ok(
    r.stats.hidden > 0 && r.fragments.every((f) => f.p.every((q) => q.every(Number.isFinite))),
  )
})
function raster(w = 100, h = 80, fn = () => 255) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    const c = fn(i % w, Math.floor(i / w))
    data.set([c, c, c, 255], i * 4)
  }
  return { width: w, height: h, data }
}
const scale = { metresPerPixel: 0.1 }
const wall = {
  mode: 'ink',
  width: 4,
  points: [
    [8, 8],
    [92, 8],
    [92, 72],
    [8, 72],
    [8, 8],
  ],
}
test('adaptive and inverted threshold recover the same shaded plan', () => {
  const sample = (x, y) =>
    60 +
    1.8 * x -
    ((x >= 8 && x <= 92 && (y === 8 || y === 72)) || (y >= 8 && y <= 72 && (x === 8 || x === 92))
      ? 55
      : 0)
  const img = raster(100, 80, sample),
    neg = raster(100, 80, (x, y) => 255 - sample(x, y))
  assert.throws(() => a.tracePlan(img, scale), /No usable/)
  for (const [m, invert] of [
    [img, false],
    [neg, true],
  ]) {
    const r = a.tracePlan(m, { ...scale, invert, adaptive: { radius: 7, contrast: 17 } })
    near(a.inspect(r.document).area, 8.3 * 6.3)
  }
})
test('repairs, inferred holes, nested rooms and erased walls are explicit and repeatable', () => {
  const img = raster(),
    strokes = [
      wall,
      {
        ...wall,
        points: [
          [35, 25],
          [65, 25],
          [65, 55],
          [35, 55],
          [35, 25],
        ],
      },
    ]
  const r = a.tracePlan(img, { ...scale, strokes, minHolePixels: 50 })
  assert.equal(r.document.levels[0].spaces.length, 2)
  assert.equal(r.document.levels[0].spaces[0].holes.length, 1)
  assert.equal(r.document.source, 'inferred')
  assert.throws(
    () =>
      a.tracePlan(img, {
        ...scale,
        strokes: [
          wall,
          {
            mode: 'erase',
            points: [
              [20, 0],
              [20, 15],
            ],
          },
        ],
      }),
    /No usable/,
  )
  assert.ok(img.data.every((c) => c === 255))
})
test('four-corner calibration preserves identity and maps trapezoid corners exactly', () => {
  const m = raster(100, 80, (x, y) => x + y)
  const r = a.rectifyPlan(
    m,
    [
      [0, 0],
      [99, 0],
      [99, 79],
      [0, 79],
    ],
    100,
    80,
  )
  assert.deepEqual(r.data, m.data)
  const t = a.rectifyPlan(
    m,
    [
      [15, 8],
      [70, 8],
      [97, 76],
      [3, 70],
    ],
    50,
    40,
  )
  assert.deepEqual(
    [0, 49, 1950, 1999].map((i) => t.data[i * 4]),
    [23, 78, 73, 173],
  )
  assert.throws(() =>
    a.rectifyPlan(
      m,
      [
        [0, 0],
        [99, 0],
        [0, 79],
        [99, 79],
      ],
      100,
      80,
    ),
  )
})
test('isolated engine exposes all new geometry primitives', () => {
  for (const k of [
    'circleProfile',
    'wallSurface',
    'profileGeometry',
    'regionGeometry',
    'profileContains',
    'extrudeRegion',
    'revolutionSurface',
    'revolveSolid',
    'evaluateSolid',
    'visibleFragments',
    'rectifyPlan',
  ])
    assert.equal(a[k], engine[k])
})
test('SVG compound circular profiles preserve native holes and reflection', () => {
  const s =
    '<svg><g transform="scale(-2 2)"><path fill-rule="evenodd" d="M0 0 H10 V10 H0 Z M7 5 a2 2 0 0 1 -4 0 a2 2 0 0 1 4 0Z"/></g></svg>'
  const u = a.importPlan(s)
  near(a.inspect(u).area, 400 - 16 * Math.PI)
  near(u.levels[0].spaces[0].holes[0].bulges[0], -1)
  const d = a.importPlan('<svg><circle r="3" cx="4" cy="5"/></svg>')
  near(a.inspect(d).area, 9 * Math.PI)
  assert.throws(() => a.importPlan(s.replace('-2 2', '-2 1')), /Non-uniform/)
})
