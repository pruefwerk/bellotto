import test from 'node:test'
import assert from 'node:assert/strict'
import { render, building, catalog, renderItem } from '../src/index.js'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
function verify(svg) {
  assert.match(svg, /^<svg .*<title>/)
  assert.doesNotMatch(svg, /NaN|undefined|Infinity|<script|<image|<foreignObject/)
  const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
  assert.equal(new Set(ids).size, ids.length)
  for (const [, id] of svg.matchAll(/(?:href="#|url\(#)([^")]+)/g)) assert.ok(ids.includes(id), id)
}
for (const type of catalog.types)
  test(type + ' · 48 variants', () => {
    const b = building(type)
    for (const roof of catalog.roofs)
      for (const view of catalog.views)
        for (const style of catalog.styles) {
          const value = render({ ...b, roof }, { view, style })
          verify(value)
          assert.equal(value, render({ ...b, roof }, { view, style }))
        }
  })
test('individual components and custom furnishing', () => {
  for (const item of catalog.furniture) {
    verify(renderItem(item))
    const b = building()
    b.floors[0].rooms[0].items = [item]
    assert.ok(render(b, { view: 'apartment' }).includes('data-item="' + item + '"'))
  }
})
test('apartment selection does not mutate the source', () => {
  const b = building(),
    copy = structuredClone(b)
  const s = render(b, { view: 'apartment', rooms: ['r0-1'] })
  assert.match(s, /r0-1/)
  assert.doesNotMatch(s, /r0-0/)
  assert.deepEqual(b, copy)
})
test('labels, diagram namespace and invalid documents', () => {
  const b = building()
  b.name = '<script>'
  verify(render(b, { prefix: 'safe' }))
  assert.throws(() => render(b, { prefix: '"' }))
  assert.throws(() => renderItem('__proto__'))
  assert.throws(() => render({ ...b, basement: false }))
  assert.throws(() => render({ ...b, roof: 'unknown' }))
  b.floors[0].rooms[0].id = 'f0'
  assert.throws(() => render(b))
})
test('gallery initialization, controls and exports using simulated DOM', async () => {
  const js = readFileSync('dist/gallery.html', 'utf8')
    .split('<script type="module">')[1]
    .split('</script>')[0]
  const dom = new Map()
  class Element {
    constructor(name, value) {
      this.value = value ?? ''
      this.children = []
      this.dataset = {}
      this.checked = false
    }
    add(v) {
      if (!this.children.length) this.value = v.value
      this.children.push(v)
    }
    append(...args) {
      this.children.push(...args)
    }
    replaceChildren() {
      this.children = []
    }
    set id(id) {
      dom.set(id, this)
    }
    setAttribute() {}
    click() {
      this.onclick?.()
    }
  }
  const get = (id) => {
    if (!dom.has(id)) dom.set(id, new Element())
    return dom.get(id)
  }
  const tabs = catalog.views.map((view) => Object.assign(new Element(), { dataset: { view } }))
  get('furnished').checked = true
  const document = {
    getElementById: get,
    createElement: () => new Element(),
    querySelectorAll: () => tabs,
  }
  const exports = []
  runInNewContext(
    js,
    {
      document,
      structuredClone,
      Option: Element,
      Blob,
      URL: { createObjectURL: (v) => exports.push(v) },
      setTimeout: () => {},
    },
    { timeout: 2000 },
  )
  assert.equal(get('heading').textContent, 'Residential')
  const preview = get('scene').innerHTML
  verify(preview)
  assert.match(preview, /id="arch-section-roof"/)
  assert.match(preview, /data-room="r0-0"/)
  assert.match(preview, />Roof services<\/text>/)
  assert.match(preview, />Living<\/text>/)
  assert.match(preview, /fill="url\(#arch-section-paper\)"/)
  get('save').click()
  assert.equal(await exports.pop().text(), preview)
  get('transparent').checked = true
  get('transparent').onchange()
  get('save').click()
  const transparent = await exports.pop().text()
  assert.doesNotMatch(transparent, /<rect width="100%" height="100%"/)
  assert.doesNotMatch(transparent, /fill="url\(#arch-section-paper\)"/)
  assert.match(transparent, /url\(#arch-section-earth\)/)
  assert.equal(get('scene').innerHTML, preview)
  get('transparent').checked = false
  get('transparent').onchange()

  get('roof').value = 'gabled'
  get('roof').onchange()
  const gable = get('scene').innerHTML
  verify(gable)
  assert.match(gable, /data-roof="gabled"/)
  assert.match(gable, /data-roof-slope="left"/)
  assert.match(gable, /data-roof-slope="right"/)
  assert.match(gable, /data-equipment="solar"/)
  get('solar').checked = false
  get('solar').onchange()
  assert.match(get('scene').innerHTML, /data-roof="gabled"/)
  assert.doesNotMatch(get('scene').innerHTML, /data-equipment="solar"/)

  for (const type of catalog.types) {
    get('type').value = type
    get('type').onchange()
    for (const tab of tabs) {
      tab.click()
      verify(get('scene').innerHTML)
    }
  }
  tabs.find((tab) => tab.dataset.view === 'section').click()
  get('kind').value = 'ward'
  get('kind').onchange()
  get('piece').value = 'desk'
  get('piece').onchange()
  assert.match(get('scene').innerHTML, /data-item="desk"/)
  get('save').click()
  get('json').click()
  assert.deepEqual(
    exports.map((e) => e.type),
    ['image/svg+xml', 'application/json'],
  )
})
