import test from 'node:test'
import assert from 'node:assert/strict'
import { wallSegments, wallGeometry } from '../src/renderers/walls.js'
import { apartment, unitScene, fixture, importPlan, templates } from '../src/index.js'
import { dist, rect2, shared } from '../src/engine/polygon.js'
import { painter } from '../src/renderers/painter.js'

test('canonical boundaries cover every opening once and no pair shares length', () => {
  for (const t in templates)
    for (const l of apartment(t, { balcony: 'corner' }).levels) {
      const parts = wallSegments(l)
      for (const op of l.openings) {
        const length = parts.filter((s) => s.op === op).reduce((n, s) => n + dist(s.a, s.b), 0)
        assert.ok(Math.abs(length - dist(op.start, op.end)) < 1e-6)
      }
      for (const [i, p] of parts.entries())
        for (const q of parts.slice(i + 1)) assert.equal(shared(p.a, p.b, q.a, q.b), null)
      for (const p of parts) if (p.other) assert.notEqual(p.room.kind, 'balcony')
    }
})
test('T junction splits a long edge, independent of room order', () => {
  const l = {
    spaces: [
      { id: 'a', polygon: rect2(0, 0, 6, 3) },
      { id: 'b', polygon: rect2(0, 3, 2, 2) },
      { id: 'c', polygon: rect2(2, 3, 4, 2) },
    ],
    openings: [],
  }
  for (let i = 0; i < 2; i++) {
    const lengths = wallSegments(l)
      .filter((s) => s.other)
      .map((s) => dist(s.a, s.b))
      .sort()
    assert.deepEqual(lengths, [2, 2, 4])
    l.spaces.reverse()
  }
})
test('front window cut matches adjacent wall, balcony doorway remains clear', () => {
  const l = apartment().levels[0],
    parts = wallSegments(l)
  for (const seg of parts.filter((p) => p.op)) {
    const top = []
    wallGeometry(
      seg,
      l,
      (q) => [q[0], q[1]],
      { view: 'isometric' },
      (p, z, h) => top.push(z + h),
    )
    if (seg.op.kind === 'window' && seg.a[0] > seg.b[0]) assert.equal(Math.max(...top), 0.22)
    if (seg.op.kind === 'balconyDoor') assert.ok(Math.max(...top) < 0.02)
  }
})
test('intersecting faces split and reverse at crossing', () => {
  const p = painter(([x, y, z]) => [x, -z], 0, true)
  p.add(
    [
      [0, 0, 0],
      [4, 4, 0],
      [4, 4, 1],
      [0, 0, 1],
    ],
    { id: 'a' },
  )
  p.add(
    [
      [0, 4, 0],
      [4, 0, 0],
      [4, 0, 1],
      [0, 4, 1],
    ],
    { id: 'b' },
  )
  const fs = p.ordered()
  assert.equal(fs.length, 3)
  for (const x of [1, 3]) {
    const visible = fs.filter((f) => f.p.some((q) => q[0] < x) && f.p.some((q) => q[0] > x)).at(-1)
    assert.equal(visible.tag.id, x === 1 ? 'b' : 'a')
  }
})
test('rotated elevated fixture hit and repeatable projection after wall mode changes', () => {
  const d = importPlan('<svg><rect id="a" width="6" height="6"/></svg>')
  d.levels[0].spaces[0].items = [fixture('wardrobe', 'w', 3, 3, { rotation: 32 })]
  const u = unitScene(d)
  for (const rotation of [0, 45, 91, 135, 180, 210, 270, 315]) {
    const o = { view: 'isometric', rotation }
    const p = u.project(o)
    assert.equal(p.hit(...p.point({ element: 'w' })).element, 'w')
    for (const walls of ['off', 'full', 'low']) assert.notEqual(p.svg, u.render({ ...o, walls }))
    assert.equal(u.render(o), p.svg)
    assert.ok(!u.render({ ...o, furnished: false }).includes('data-element="w"'))
  }
})
