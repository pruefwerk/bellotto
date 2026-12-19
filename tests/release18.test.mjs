import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createScene,
  styles,
  styleInfo,
  defineStyle,
  renderItem,
  renderEnvelope,
  junction,
} from '../src/index.js'
import * as engine from '../src/engine/engine.js'
import { residence } from '../examples/spatial.mjs'
import { indigo, orchard } from '../src/styles/stylePacks.js'
import { readFileSync } from 'node:fs'

const all = [...styles, indigo, orchard]
const data = residence(),
  building = createScene(data),
  unit = building.openApartment(Object.keys(data.interiors)[0])
function standalone(svg) {
  const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
  assert.equal(ids.length, new Set(ids).size)
  for (const [, id] of svg.matchAll(/(?:url\(#|href="#)([^")]+)/g)) assert(ids.includes(id), id)
  assert.doesNotMatch(svg, /<(?:script|image|foreignObject)\b|href="(?!#)|NaN|undefined|Infinity/)
}
test('Both entry points expose the complete immutable SVG catalog', () => {
  assert.deepEqual(engine.styles, styles)
  assert(Object.isFrozen(styles))
  for (const name of 'technical blueprint ink graphite minimal clay watercolor fresco storybook night industrial'.split(
    ' ',
  ))
    assert(styles.includes(name))
  assert.equal(new Set(all.map((s) => styleInfo(s).name)).size, all.length)
  for (const style of all) {
    const info = styleInfo(style)
    assert(Object.isFrozen(info))
    assert.deepEqual(info, engine.styleInfo(structuredClone(style)))
    for (const key of ['paper', 'ink', 'roof', 'leaf']) assert.match(info[key], /^#[0-9a-f]{6}$/i)
  }
  assert.throws(() => styleInfo('missing'))
})
test('Every named preset can be customized without mutating its swatches', () => {
  for (const base of styles) {
    const before = styleInfo(base)
    const custom = defineStyle({
      name: 'extra',
      base,
      palette: { roof: '#314375' },
      materials: { wall: 'wash', wood: 'pencil' },
    })
    assert.equal(styleInfo(custom).roof, '#314375')
    assert.deepEqual(engine.defineStyle(structuredClone(custom)), custom)
    assert.deepEqual(styleInfo(base), before)
  }
  assert.throws(() =>
    defineStyle({ name: 'bad', base: 'watercolor', palette: { roof: 'url(#roof)' } }),
  )
})
test('Style changes preserve device anchors and picking in both open views', () => {
  for (const [scene, view] of [
    [building, 'site'],
    [unit, 'isometric'],
  ]) {
    const opts = { view, aggregate: 'individual' },
      ref = scene.project(opts)
    assert.equal(ref.svg, scene.project({ ...opts, style: 'siteframe' }).svg)
    assert(ref.clusters.length > 0)
    const images = new Set()
    for (const style of all) {
      const p = scene.project({ ...opts, style })
      assert.deepEqual(p.clusters, ref.clusters)
      for (const a of scene.document().attachments)
        assert.deepEqual(p.point(a.anchor), ref.point(a.anchor))
      for (const c of p.clusters) assert.deepEqual(p.hit(c.x, c.y), ref.hit(c.x, c.y))
      standalone(p.svg)
      images.add(p.svg)
    }
    assert.equal(images.size, all.length)
  }
})
test('Technical and blueprint drawings hide paper on transparent plans and retain the scale', () => {
  for (const style of ['technical', 'blueprint'])
    for (const transparent of [true, false]) {
      const svg = unit.render({ style, view: 'floor', transparent })
      assert.equal(svg.includes('grid)'), !transparent)
      assert.match(svg, />1 m<\/text>/)
    }
})
test('Furniture, solid envelopes and the entire comparison sheet resolve their own paint references', () => {
  const shape = junction('cross')
  for (const style of all) {
    standalone(renderItem('sofa', { style, prefix: 'furniture' }))
    standalone(renderEnvelope(shape, { style, prefix: 'solid' }).svg)
  }
  const sheet = readFileSync(new URL('../dist/style-sheet.svg', import.meta.url), 'utf8')
  standalone(sheet)
  assert.equal(sheet.match(/<svg\b/g).length, all.length + 1)
})
