import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as a from '../src/index.js'
import { ring, area, triangles, intersectionArea } from '../src/engine/polygon.js'
import { shell } from '../src/engine/solid.js'
const near = (x, y) => assert.ok(Math.abs(x - y) < 0.001, x + ' vs ' + y)
test('all apartment layouts, styles and views', () => {
  for (const t in a.templates) {
    const u = a.createScene(a.apartment(t))
    assert.ok(u.summary().walls.length)
    for (const view of ['floor', 'isometric', 'cutaway', 'section', 'exploded'])
      for (const style of a.styles) {
        const s = u.render({ view, style, rotation: 23.5 })
        assert.match(s, /^<svg/)
        assert.doesNotMatch(s, /NaN|undefined|Infinity/)
      }
  }
})
test('balcony & rail matrix and kitchen runs', () => {
  for (const balcony of a.balconies)
    for (const rail of a.rails) {
      const u = a.unitScene(a.apartment('family', { rail, balcony }))
      assert.equal(u.route('l0-hall', 'l0-outside').length, 3)
      near(u.summary().area, 140)
      assert.ok(u.render({ view: 'isometric' }).includes('l0-outside'))
    }
  for (const kitchen of a.layouts) a.unitScene(a.apartment('openPlan', { kitchen, balcony: false }))
})
test('stairs connect levels, windows do not connect rooms', () => {
  const d = a.apartment('maisonette'),
    s = a.unitScene(d)
  assert.ok(s.route('l0-outside', 'l1-n0').includes('l1-n2'))
  d.links = []
  assert.equal(a.unitScene(d).route('l0-hall', 'l1-n0'), null)
  const door = d.levels[0].openings.find((o) => o.kind === 'balconyDoor')
  door.kind = 'window'
  assert.equal(a.unitScene(d).route('l0-outside', 'l0-hall'), null)
  d.levels[0].openings.push({ ...door, id: 'extra' })
  assert.throws(() => a.inspect(d), /Overlapping/)
})
test('immutable edits, rotations, explicit dimensions and guarded attachments', () => {
  const s = a.unitScene(a.apartment()),
    item = a.fixture('plant', 'example', 5, 5)
  const v = s
    .edit({ action: 'place', id: 'l0-hall', item })
    .edit({ action: 'move', id: 'example', rotation: 41, width: 0.32, x: 6 })
  assert.ok(!s.elements().some((e) => e.id === item.id))
  const u = v.attach({
    id: 'm',
    object: 'Example',
    anchor: { element: 'example', mode: 'relative', x: 0.5, y: 0.5, z: 1 },
  })
  near(u.resolve(u.document().attachments[0].anchor).position[0], 6)
  assert.deepEqual(u.inspectRemoval('l0').attachments, ['m'])
  assert.throws(() => u.edit({ action: 'remove', id: 'example' }))
  assert.throws(() => u.edit({ action: 'move', id: 'example', x: -100 }))
  assert.throws(() => v.edit({ action: 'move', id: 'example', height: 4 }))
  v.edit({ action: 'remove', id: 'example' })
})
test('projection inversion, hidden level and linked apartment', () => {
  const u = a.unitScene(a.apartment('maisonette'))
  for (const view of ['floor', 'isometric', 'cutaway', 'exploded'])
    for (const rotation of [-62.3, 0, 45, 103, 360]) {
      const p = u.project({ view, rotation }),
        a = { element: 'l0-hall', mode: 'local', x: 3, y: 0.5, z: 1 }
      const [x, y, z] = u.resolve(a).position
      const [i, j] = p.unproject(a.element, ...p.point(a), z)
      near(x, i)
      near(y, j)
      if (view !== 'exploded') assert.equal(p.point({ element: 'l1-hall' }), null)
    }
  const b = a.block('b'),
    f = b.wings[0].model.floors[0]
  f.rooms[0].apartment = 'a'
  const key = 'b/w0/floor/' + f.id + '/apartment/a'
  const scene = a.createScene({ ...a.site([b]), interiors: { [key]: u.document() } })
  assert.ok(scene.openApartment(key))
  assert.ok(scene.inspectRemoval('b').hasDependencies)
})
test('concave polygons, exact clipping and invalid inputs', () => {
  const p = [
    [0, 0],
    [4, 0],
    [4, 1],
    [1, 1],
    [1, 4],
    [0, 4],
  ]
  near(area(p), 7)
  near(intersectionArea(p, p), 7)
  near(
    triangles(p).reduce((s, t) => s + area(t), 0),
    7,
  )
  assert.throws(() =>
    ring([
      [0, 0],
      [4, 4],
      [1, 4],
      [4, 0],
    ]),
  )
  assert.throws(() => a.importPlan('<svg><path d="M0 0"/></svg>'))
  const d = a.importPlan('<svg><rect width="100" height="50" data-kind="wc"/></svg>', 0.01)
  near(a.inspect(d).area, 0.5)
  const original = a.apartment('maisonette')
  assert.deepEqual(a.importPlan(a.interchange(original)), original)
})
test('solid union volumes and gabled intersections', () => {
  function volume(faces) {
    let v = 0
    for (const [a, ...p] of faces)
      for (let i = 1; i < p.length; i++) {
        const b = p[i - 1],
          c = p[i]
        v +=
          (a[0] * (b[1] * c[2] - b[2] * c[1]) +
            a[1] * (b[2] * c[0] - b[0] * c[2]) +
            a[2] * (b[0] * c[1] - b[1] * c[0])) /
          6
      }
    return v
  }
  const b = a.block('b', 'rectangle', { roof: 'flat', floors: 1 }),
    w = b.wings[0],
    box = (x) => shell({ ...w, x }, b).map((f) => f.p)
  for (const x of [0, 1, 7, 23, 24, 29])
    near(volume(a.unionSolids([box(0), box(x)])), (24 + Math.min(x, 24)) * 14 * 3)
  w.roof = 'gabled'
  b.wings.push({ ...w, id: 'two', x: 10, y: 6 })
  assert.ok(a.valleys(a.unionWings(b)).length)
  b.rotation = 17.8
  w.footprint = [
    [0, 0],
    [24, 0],
    [24, 6],
    [8, 6],
    [8, 14],
    [0, 14],
  ]
  const s = a.createScene(a.site([b]))
  assert.throws(() => s.resolve({ element: 'b/w0/roof', mode: 'surface', u: 0.8, v: 0.9 }))
  for (const view of ['plan', 'site', 'elevation', 'site-exploded'])
    assert.doesNotMatch(s.render({ view }), /NaN|undefined|Infinity/)
})
test('callout collision displacement and escaping', () => {
  const d = a.apartment()
  for (let i = 0; i < 4; i++) {
    const id = 'r' + i
    d.attachments.push({ id, object: '<text>', anchor: { element: 'l0-hall' } })
    d.overlays.push({ type: 'callout', attachment: id })
  }
  const p = a.createScene(d).project({ aggregate: 'individual' })
  assert.equal(new Set([...p.svg.matchAll(/M0 0L([^"]+)/g)].map((m) => m[1])).size, 4)
  assert.match(p.svg, /&lt;text&gt;/)
})
test('standalone studio script, simulated controls and JSON transfer', () => {
  const html = readFileSync('dist/studio.html', 'utf8'),
    scripts = html
      .split('<script>')
      .slice(1)
      .map((s) => s.split('</script>')[0])
  class Element {
    constructor(value = '') {
      this.style = {}
      this.value = value
      this.checked = true
      this.firstElementChild = { style: {} }
    }
    append() {}
    querySelectorAll() {
      return []
    }
    replaceChildren(...opts) {
      this.options = opts
      this.value = opts[0]?.value ?? ''
    }
  }
  const elements = Object.fromEntries(
    [...html.matchAll(/id="(\w+)"[^>]*?(?:value="([^"]*)"|>)/g)].map((m) => [
      m[1],
      new Element(m[2]),
    ]),
  )
  const document = { getElementById: (id) => elements[id], createElement: () => new Element() }
  const execute = new Function('document', 'Option', ...[scripts.join('\n') + ';return ()=>doc'])
  const get = execute(document, function (text, value) {
    this.value = value
  })
  assert.equal(get().name, 'family')
  elements.view.value = 'floor'
  elements.view.onchange()
  elements.labels.checked = false
  elements.labels.onchange()
  elements.labels.checked = true
  elements.labels.onchange()
  elements.view.value = 'isometric'
  elements.view.onchange()
  elements.template.value = 'maisonette'
  elements.generate.onclick()
  assert.equal(get().levels.length, 2)
  elements.undo.onclick()
  assert.equal(get().levels.length, 1)
  elements.redo.onclick()
  assert.equal(get().levels.length, 2)
  elements.link.onclick()
  assert.equal(get().attachments.length, 1)
  elements.code.value = '{}'
  elements.apply.onclick()
  assert.equal(elements.notice.className, 'error')
  assert.equal(get().attachments.length, 1)
})
test('extend plan, connect a new room and refuse occupied deletion', () => {
  const s = a.unitScene(a.importPlan('<svg><rect id="hall" width="3" height="3"/></svg>'))
  const u = s.edit({
    action: 'addRoom',
    id: 'l0',
    room: {
      id: 'guest',
      kind: 'wc',
      polygon: [
        [3, 0],
        [5, 0],
        [5, 3],
        [3, 3],
      ],
    },
  })
  const v = u.edit({
    action: 'addOpening',
    id: 'l0',
    opening: { id: 'd', kind: 'door', a: 'hall', b: 'guest', start: [3, 1], end: [3, 2] },
  })
  assert.deepEqual(v.route('guest', 'hall'), ['guest', 'hall'])
  assert.throws(() => v.edit({ action: 'removeRoom', id: 'guest' }))
  assert.deepEqual(
    v
      .edit({ action: 'removeOpening', id: 'd' })
      .edit({ action: 'removeRoom', id: 'guest' })
      .document(),
    s.document(),
  )
})
test('isometric depth hides an anchor underneath furniture', () => {
  const d = a.apartment()
  const element = d.levels[0].spaces[1].items[0].id
  d.attachments = [
    { id: 'ref', object: 'ref', anchor: { element, mode: 'relative', x: 0.5, y: 0.5, z: 0 } },
  ]
  d.overlays = [{ type: 'marker', attachment: 'ref' }]
  const s = a.unitScene(d)
  assert.equal(s.project({ view: 'isometric' }).clusters.length, 1)
  assert.equal(s.project({ view: 'isometric', visibility: 'hide' }).clusters.length, 0)
})
