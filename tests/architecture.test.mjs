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
test('Fresco sections keep the floor labels clear of the soil and use independent materials', () => {
  const options = { view: 'section', style: 'fresco', prefix: 'villa' }
  for (const roof of catalog.roofs) {
    const model = { ...building(), roof }
    const svg = render(model, options)
    verify(svg)
    assert.equal(svg, render(model, { style: 'fresco', prefix: 'villa' }))
    assert.match(svg, /data-equipment="solar"/)
    assert.match(svg, /fill="url\(#villa-solar\)"/)
    assert.match(svg, /fill="url\(#villa-leather\)"/)
    if (['gabled', 'pitched'].includes(roof)) assert.match(svg, /fill="url\(#villa-tiles\)"/)
    for (const view of [svg, render(model, { ...options, transparent: true })]) {
      const soil = view.match(/<rect fill="url\(#villa-soil\)" x="([\d.]+)"/)
      const label = view.match(
        /<text x="([\d.]+)" [^>]*text-anchor="end" fill="#263f38"[^>]*>Basement<\/text>/,
      )
      assert.ok(label && soil && Number(label[1]) + 30 < Number(soil[1]))
    }
    const empty = render(
      { ...model, equipment: [], basement: false },
      { ...options, transparent: true, furnished: false },
    )
    verify(empty)
    assert.doesNotMatch(
      empty,
      /data-item=|data-equipment=|url\(#villa-tooth\)|<rect width="100%"|>Basement<|>Plant room</,
    )
  }
  const model = building('residential', 1)
  model.floors[0].name = 'WWWWWWWWWWWWWW'
  model.floors[0].rooms[0].name = 'Living & dining <east>'
  const custom = render(model, options)
  assert.match(custom, />W+…<\/text>/)
  assert.match(custom, /<title>Living &amp; dining &lt;east&gt;<\/title>/)
})

test('Fresco cutaways follow the selected floor and keep the exported SVG self-contained', () => {
  const options = { view: 'cutaway', style: 'fresco', prefix: 'villa' }
  for (const type of catalog.types) {
    const model = building(type)
    for (const roof of catalog.roofs) {
      const house = { ...model, roof }
      const original = structuredClone(house)
      const svg = render(house, options)
      verify(svg)
      assert.equal(svg, render(house, { ...options, floor: 'f2' }))
      assert.deepEqual(house, original)
      assert.match(svg, /data-room="r2-0"/)
      assert.doesNotMatch(svg, /data-room="r0-/)
      assert.match(svg, /data-equipment="solar"/)
      assert.match(svg, /url\(#villa-tooth\)/)
      assert(svg.includes('data-roof="' + roof + '"'))
      const bare = render(
        { ...house, equipment: [] },
        { ...options, floor: 'f0', transparent: true, furnished: false },
      )
      verify(bare)
      assert.match(bare, /data-room="r0-2"/)
      assert.doesNotMatch(bare, /data-item=|data-equipment=|url\(#villa-tooth\)|<rect width="100%"/)
    }
  }
  const b = building('residential', 1)
  b.floors[0].rooms = catalog.furniture.slice(0, 12).map((k, i) => ({
    kind: 'empty',
    id: 'custom' + i,
    name: '<room>',
    items: [k, ...catalog.furniture.slice(9)],
  }))
  const edited = render(b, options)
  verify(edited)
  assert.match(edited, /&lt;room&gt;/)
  for (const item of catalog.furniture) assert(edited.includes('data-item="' + item + '"'))
  assert.throws(() => render(b, { ...options, floor: 'missing' }), /Unknown floor/)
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
  const tabs = [...catalog.views, 'cutaway'].map((view) =>
    Object.assign(new Element(), { dataset: { view } }),
  )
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

  get('style').value = 'fresco'
  get('style').onchange()
  assert.equal(get('scene').className, 'cutaway')
  assert.equal(get('level').value, 'f2')
  const cutaway = get('scene').innerHTML
  verify(cutaway)
  assert.match(cutaway, /data-room="r2-0"/)
  assert.doesNotMatch(cutaway, /data-equipment="solar"/)
  get('save').click()
  assert.equal(await exports.pop().text(), cutaway)
  get('level').value = 'f1'
  get('level').onchange()
  get('piece').value = 'desk'
  get('piece').onchange()
  assert.match(get('scene').innerHTML, /data-room="r1-0"/)
  assert.match(get('scene').innerHTML, /data-item="desk"/)
  tabs.find((tab) => tab.dataset.view === 'section').click()
  const section = get('scene').innerHTML
  verify(section)
  assert.match(section, /url\(#arch-tiles\)/)
  assert.match(section, />Basement<\/text>/)
  assert.match(section, /data-item="desk"/)
  assert.doesNotMatch(section, /data-equipment="solar"/)
  get('save').click()
  assert.equal(await exports.pop().text(), section)
  get('style').value = 'siteframe'
  get('style').onchange()
  assert.equal(get('scene').className, 'section')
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
