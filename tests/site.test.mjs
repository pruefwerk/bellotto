import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createScene,
  render,
  block,
  site,
  building,
  forms,
  styles,
  views,
  roofs,
} from '../src/index.js'
import { demo } from '../src/demo.js'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
const r = 'west/w0/floor/f1/room/r1-1'
function verify(svg) {
  assert.doesNotMatch(svg, /NaN|Infinity|undefined|<script|onerror=/)
  const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
  assert.equal(new Set(ids).size, ids.length)
  for (const [, id] of svg.matchAll(/(?:href="#|url\(#)([^")]+)/g)) assert.ok(ids.includes(id), id)
}
test('12 forms with all ten roof options', () => {
  for (const form of Object.keys(forms))
    for (const roof of roofs) verify(render(site([block('b', form, { roof })])))
})
test('all styles and projections', () => {
  const scene = createScene(demo())
  for (const view of views) for (const style of styles) verify(scene.render({ view, style }))
})
test('five placement modes and rotation', () => {
  const s = createScene(demo())
  const p = (a) => s.resolve({ element: r, ...a }).position
  assert.deepEqual(p({}), p({ mode: 'relative', x: 0.5, y: 0.5, z: 0.5 }))
  assert.deepEqual(
    p({ mode: 'local', x: 0, y: 0, z: 0 }),
    p({ mode: 'relative', x: 0, y: 0, z: 0 }),
  )
  assert.equal(p({ mode: 'named', name: 'ceiling-center' })[2], 6)
  assert.equal(
    s.resolve({ element: r + '/north', mode: 'surface', u: 0.5, v: 0.5, offset: 0.1 }).position[1],
    2.9,
  )
  assert.deepEqual(
    s.resolve({ element: 'east/w0', mode: 'local', x: 1, y: 2, z: 0 }).position,
    [71, 25, 0],
  )
  assert.throws(() => p({ mode: 'local', x: -1, y: 0, z: 0 }))
  assert.throws(() => p({ mode: 'relative', x: 2, y: 0, z: 0 }))
})
test('apartment ancestry and immutable relocation', () => {
  const doc = demo()
  doc.buildings[0].wings[0].model.floors[1].rooms[1].apartment = 'apt'
  const s = createScene(doc)
  assert.deepEqual(s.inspectRemoval('west/w0/floor/f1/apartment/apt').attachments, ['a'])
  assert.equal(s.move('a', { element: 'park' }).inspectRemoval('west').hasDependencies, false)
  assert.throws(() => s.relocate({ a: { element: 'park' }, b: { element: 'absent' } }))
  assert.ok(s.inspectRemoval('west').hasDependencies)
  assert.throws(() => s.attach(doc.attachments[0]))
})
test('all overlay kinds and grouping modes', () => {
  const d = demo()
  for (const type of ['region', 'boundary', 'highlight', 'heatmap'])
    d.overlays.push({ type, element: r, value: 0.6 })
  for (const type of ['dimension', 'path']) d.overlays.push({ type, via: ['a', 'b', 'c'] })
  for (const type of ['marker', 'label'])
    d.overlays.push({ type, attachment: 'd', text: '<sample>' })
  const s = createScene(d)
  for (const aggregate of [
    'individual',
    'container',
    'category',
    'proximity',
    'space',
    'semantic',
    'priority',
  ]) {
    const p = s.project({ aggregate })
    verify(p.svg)
    assert.ok(p.hit(p.clusters[0].x, p.clusters[0].y).attachments.length)
  }
  assert.ok(s.project({ visibility: 'hide' }).clusters.length < s.project().clusters.length)
  assert.throws(() =>
    s.render({ overlays: [{ type: 'icon', attachment: 'a', path: '" onerror="' }] }),
  )
})
test('stable references on rename and insertion', () => {
  const d = demo(),
    s = createScene(d),
    f = d.buildings[0].wings[0].model.floors
  f[1].name = 'Changed'
  f.unshift({ id: 'extra', name: 'New', rooms: [{ id: 'empty', kind: 'empty' }] })
  assert.equal(
    createScene(d).resolve({ element: r }).position[2],
    s.resolve({ element: r }).position[2] + 3,
  )
})
test('legacy CLI round trip', () => {
  const run = (...a) => execFileSync(process.execPath, ['src/cli.js', ...a], { encoding: 'utf8' })
  assert.equal(JSON.parse(run('upgrade', 'examples/residential.json')).version, 2)
  assert.equal(
    run('render', 'examples/site.json', '--view=plan').trim(),
    render(demo(), { view: 'plan' }),
  )
})
test('drawing baselines', () => {
  const gold = JSON.parse(readFileSync('tests/fixtures/drawings.json'))
  for (const [key, hash] of Object.entries(gold)) {
    const [view, style] = key.split('/')
    const svg = view === 'legacy' ? render(building()) : render(demo(), { view, style })
    assert.equal(createHash('sha256').update(svg).digest('hex'), hash, key)
  }
})
test('standalone site playground simulated controls', () => {
  const source = readFileSync('dist/site.html', 'utf8')
    .split('<script type="module">')[1]
    .split('</script>')[0]
  const nodes = new Map()
  class El extends EventTarget {
    constructor(name, value) {
      super()
      this.value = value
      this.children = []
      this.dataset = {}
      this.checked = true
      this.firstElementChild = this
    }
    setAttribute() {}
    append(x) {
      this.children.push(x)
    }
    add(x) {
      if (!this.children.length) this.value = x.value
      this.append(x)
    }
    replaceChildren() {
      this.children = []
    }
    querySelectorAll() {
      return []
    }
  }
  const get = (id) => {
    if (!nodes.has(id)) nodes.set(id, new El())
    return nodes.get(id)
  }
  const document = { getElementById: get, createElement: () => new El() }
  runInNewContext(
    source,
    { structuredClone, document, Option: El, AbortController, CustomEvent },
    { timeout: 5000 },
  )
  for (const tab of get('tabs').children) {
    tab.onclick()
    verify(get('scene').innerHTML)
  }
  get('form').value = 'U'
  get('form').onchange()
  get('rotation').value = '90'
  get('rotation').onchange()
  get('style').value = 'blueprint'
  get('style').onchange()
  assert.match(get('scene').innerHTML, /0d305b/)
  get('source').value = '{}'
  get('apply').onclick()
  assert.ok(get('err').textContent)
})
test('viewer events, focus, multi-selection and read-only proposals', async () => {
  const { createViewer } = await import('../src/viewer/viewer.js')
  const host = new EventTarget(),
    s = createScene(demo()),
    events = []
  host.firstElementChild = { setAttribute() {} }
  host.querySelectorAll = () => []
  host.replaceChildren = () => {}
  host.closest = () => host
  for (const name of [
    'element.select',
    'attachment.select',
    'anchor.pick',
    'scene.hover',
    'placement.propose',
  ])
    host.addEventListener(name, (e) => events.push(e))
  const viewer = createViewer(host, s)
  function fire(type, dataset, props = {}) {
    host.dataset = dataset
    host.dispatchEvent(Object.assign(new Event(type), props))
  }
  fire('keydown', { element: 'west/w0' }, { key: 'Enter' })
  fire('click', { attachments: 'a' }, { shiftKey: true })
  assert.deepEqual(events.at(-1).detail.selection, ['west/w0', 'a'])
  assert.ok(viewer.fit())
  fire('pointerdown', { attachments: 'a' }, { clientX: 0, clientY: 0 })
  fire('pointermove', { element: 'north/w0' }, { clientX: 30, clientY: 20, buttons: 1 })
  fire('pointerup', { element: 'north/w0' })
  assert.equal(events.at(-1).detail.anchor.element, 'north/w0')
  assert.equal(s.document().attachments[0].anchor.element, r)
  viewer.update({ view: 'section', wing: 'north/w0' })
  viewer.reveal('a')
  assert.ok(viewer.focus('a'))
  viewer.destroy()
})
