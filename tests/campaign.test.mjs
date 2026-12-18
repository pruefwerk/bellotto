import test from 'node:test'
import assert from 'node:assert/strict'
import {
  block,
  junction,
  junctions,
  renderEnvelope,
  forms,
  roofs,
  inspectSolid,
  unionSolids,
  unionWings,
  roofNetwork,
  site,
  createScene,
  createSiteMeshModel,
  apartment,
  unitScene,
  createGeometryPreview,
  createSiteGeometryPreview,
} from '../src/index.js'
import { siteStore } from '../src/engine/siteMesh.js'
import { shell } from '../src/engine/solid.js'
import { edges, spin } from '../src/engine/polygon.js'
const near = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, x + ' vs ' + y)
const volume = (f) => inspectSolid(f).volume
const box = (x, y, z = 0, width = 8, depth = 8) => {
  const b = block('a', 'rectangle', { x, y, roof: 'flat', floors: 1 })
  return shell({ ...b.wings[0], z, width, depth }, b).map((f) => f.p)
}
test('perpendicular gables produce analytical volume, four real valleys and no artificial triangle seams', () => {
  for (const a of [0, 23.5, 90, 195, 343]) {
    const b = { ...junction(), rotation: a, x: 452, y: -194 }
    const faces = unionWings(b),
      r = inspectSolid(faces),
      runs = roofNetwork(faces)
    const rise = Math.tan((34 * Math.PI) / 180) * 6
    assert.ok(r.closed)
    near(r.volume, 480 * 9 + 264 * rise)
    assert.equal(runs.filter((e) => e.kind === 'ridge').length, 4)
    near(
      runs.filter((e) => e.kind === 'ridge').reduce((n, e) => n + e.length, 0),
      52,
    )
    const valleys = runs.filter((e) => e.kind === 'valley')
    assert.equal(valleys.length, 4)
    for (const s of valleys) near(s.length, Math.hypot(6, 6, rise))
  }
})
test('all generated combinations produce closed boundaries with both roof axes', () => {
  for (const form in forms)
    for (const roof of roofs)
      for (const roofAxis of ['x', 'y']) {
        const b = block('b', form, { roof, roofAxis, rotation: 18.75 })
        const t = inspectSolid(unionWings(b))
        assert.ok(
          t.closed && t.volume > 0 && t.surfaceArea > 0,
          JSON.stringify({ form, roof, roofAxis, t }),
        )
      }
})
test('closed concave prisms accept reversed winding and reject inconsistent and open input', () => {
  const s = [
    [0, 0],
    [6, 0],
    [6, 2],
    [2, 2],
    [2, 6],
    [0, 6],
  ]
  const at = (p, h) => [...p, h]
  const prism = [
    s.map((p) => at(p, 0)).reverse(),
    s.map((p) => at(p, 3)),
    ...edges(s).map(([a, b]) => [at(a, 0), at(b, 0), at(b, 3), at(a, 3)]),
  ]
  const r = unionSolids([prism.map((p) => p.slice().reverse()), box(1, 1, 0, 4, 4)])
  near(volume(r), (20 + 16 - 7) * 3)
  assert.ok(inspectSolid(r).closed)
  assert.throws(() => unionSolids([prism.slice(1)]), /closed/)
  const wrong = structuredClone(prism)
  wrong[1].reverse()
  assert.throws(() => unionSolids([wrong]), /oriented/)
  const bent = structuredClone(prism)
  bent[0][0][2] += 0.3
  assert.throws(() => unionSolids([bent]), /planar/)
  assert.throws(
    () =>
      unionSolids([
        [
          [
            [1e90, 0, 0],
            [0, 1, 0],
            [1, 1, 0],
          ],
        ],
      ]),
    /Invalid/,
  )
})
test('shifted, nested and disjoint solids agree with independent overlap volumes in both orders', () => {
  const a = box(0, 0)
  for (const x of [0, 2, 7.99, 8, 10])
    for (const y of [0, 4])
      for (const z of [0, 1, 3.2]) {
        const b = box(x, y, z),
          expected = 384 - Math.max(0, 8 - x) * (8 - y) * Math.max(0, 3 - z)
        for (const pair of [
          [a, b],
          [b, a],
        ])
          near(volume(unionSolids(pair)), expected)
      }
  near(volume(unionSolids([a, box(2, 2, 0, 4, 4)])), 192)
  const rotated = box(0, 0).map((f) =>
    f.map(([x, y, z]) => [...spin([x - 4, y - 4], 33).map((n) => n + 4), z]),
  )
  const u = unionSolids([a, rotated])
  assert.ok(inspectSolid(u).closed)
  near(volume(u), volume(unionSolids([rotated, a])))
})
test('component cache invalidates both sides of a merge or separation and retains distant wings', () => {
  const house = junction()
  house.wings.push({ ...house.wings[0], id: 'west', x: 64 })
  const st = siteStore(site([house]), true),
    model = st.model
  model.mesh()
  assert.equal(st.cacheStats().componentBuilds, 2)
  model.updateWing('house', 'south', { pitch: 25 })
  assert.equal(st.cacheStats().componentReuses, 1)
  assert.equal(st.cacheStats().componentBuilds, 3)
  for (const x of [19, 28, 64, 69]) {
    model.updateWing('house', 'west', { x })
    const next = model.mesh()
    // The retained stream uses the original site origin. An independent
    // model recenters the camera origin on the new extents.
    const cold = createSiteMeshModel(model.document()).mesh()
    assert.equal(next.opaque.length, cold.opaque.length)
    assert.deepEqual(next.owners, cold.owners)
    for (let i = 0; i < next.opaque.length; i++) {
      const k = i % 7
      if (k < 3) near(next.opaque[i] + next.origin[k], cold.opaque[i] + cold.origin[k], 1e-5)
      else assert.equal(next.opaque[i], cold.opaque[i])
    }
    assert.ok(inspectSolid(unionWings(model.document().buildings[0])).closed)
  }
  const prev = model.mesh()
  assert.throws(() => model.updateWing('house', 'main', { roofAxis: 'z' }), /axis/)
  assert.equal(model.mesh(), prev)
})
test('stable roof anchors, triangular solid picks and projection cache follow the wing axis', () => {
  const b = block('hall', 'rectangle', { roof: 'gabled', roofAxis: 'y', pitch: 30 })
  const scene = createScene(site([b]))
  const anchor = { element: 'hall/w0/roof', mode: 'relative', x: 0.5, y: 0.25, z: 0 }
  near(scene.resolve(anchor).position[2], 9 + 12 * Math.tan(Math.PI / 6))
  for (const view of ['site', 'plan']) {
    const p = scene.project({ view, solid: true })
    assert.equal(p.hit(...p.point(anchor)).element, 'hall/w0')
  }
  const m = createSiteMeshModel(site([b]))
  const v = m.mesh()
  const rec = m.updateWing('hall', 'w0', { roofAxis: 'x' })
  assert.equal(rec.rebuiltBuildings, 1)
  assert.notDeepEqual(v.opaque, m.mesh().opaque)
})
test('illustrated envelope uses the same shell in every projection and emits standalone references', () => {
  for (const k of junctions) {
    const b = junction(k),
      ref = inspectSolid(unionWings(b))
    for (const view of ['plan', 'isometric', 'elevation'])
      for (const palette of ['slate', 'graphite', 'tile', 'ink']) {
        const { report, svg } = renderEnvelope(b, { view, palette, rotation: 12.7 })
        assert.deepEqual(report, ref)
        assert.doesNotMatch(svg, /NaN|undefined|Infinity/)
        const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
        assert.equal(ids.length, new Set(ids).size)
        for (const [, id] of svg.matchAll(/(?:url\(#|href="#)([\w-]+)/g))
          assert.ok(ids.includes(id))
      }
  }
  assert.throws(() => renderEnvelope(junction(), { prefix: '"bad' }))
})
test('avoiding collisions keeps model coordinates stable and makes every displaced object selectable', () => {
  const doc = apartment('family'),
    target = { element: 'l0-s0' }
  doc.attachments = Array.from({ length: 18 }, (_, i) => ({
    id: 'm' + i,
    object: 'Object ' + i,
    anchor: target,
  }))
  doc.overlays = doc.attachments.map(({ id }, i) => ({
    type: i % 3 === 0 ? 'label' : 'badge',
    attachment: id,
    text: 'Measured value ' + i,
    priority: 20 - i,
  }))
  const u = unitScene(doc)
  const opts = {
    view: 'floor',
    collision: 'avoid',
    aggregate: 'individual',
    labelPlacement: 'clear',
  }
  const plan = u.project(opts)
  assert.equal(plan.clusters.length, 18)
  assert.ok(plan.clusters.filter((m) => m.anchor).length >= 17)
  const boxes = []
  for (const m of plan.clusters) {
    assert.ok(!m.collision)
    if (m.anchor) assert.deepEqual(m.anchor, plan.point(target))
    const r = m.box ?? [m.x - 16, m.y - 16, m.x + 16, m.y + 16]
    assert.deepEqual(plan.hit((r[0] + r[2]) / 2, (r[1] + r[3]) / 2), { attachments: m.ids })
    assert.ok(!boxes.some((b) => b[0] < r[2] && b[2] > r[0] && b[1] < r[3] && b[3] > r[1]))
    boxes.push(r)
  }
  assert.equal(u.render(opts), unitScene(doc).render(opts))
  assert.throws(() => u.project({ ...opts, collision: 'unsupported' }))
})
test('bounded layouts surface exhaustion instead of losing attachment identifiers', () => {
  const b = block('b'),
    d = site([b])
  d.attachments = Array.from({ length: 55 }, (_, i) => ({
    id: 'p' + i,
    object: 'Object ' + i,
    anchor: { element: 'b/w0' },
  }))
  d.overlays = d.attachments.map((a) => ({ type: 'marker', attachment: a.id }))
  const p = createScene(d).project({
    view: 'plan',
    collision: 'avoid',
    aggregate: 'individual',
    zoom: 0.25,
  })
  assert.equal(p.clusters.length, 55)
  assert.ok(p.clusters.some((c) => c.collision))
})
test('structural edits revalidate the whole model while retaining matching depth pairs', () => {
  let model = unitScene(apartment('family', { balcony: 'corner', rail: 'glass' }))
  const opts = { view: 'isometric', walls: 'full', rotation: 27 }
  const op = model.document().levels[0].openings.find((o) => o.kind === 'window')
  model.render(opts)
  for (const cmd of [
    { action: 'removeOpening', id: op.id },
    { action: 'addOpening', id: 'l0', opening: op },
    { action: 'finish', id: 'l0-outside', rail: 'metal' },
    { action: 'levelHeight', id: 'l0', height: 3.2 },
  ]) {
    model = model.edit(cmd)
    const p = model.project(opts),
      w = model.workStats()
    assert.equal(w.validation.scope, 'unit')
    assert.ok(w.visibility.reusedFaces > 0 && w.visibility.reusedEdges > 0)
    assert.equal(p.svg, unitScene(model.document()).render(opts))
  }
})
