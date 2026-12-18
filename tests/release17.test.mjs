import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createScene,
  createViewer,
  createMarkerChannel,
  defineStyle,
  styles,
  unitScene,
  apartment,
  block,
  site,
  junction,
  renderEnvelope,
} from '../src/index.js'
import { indigo, orchard } from '../src/styles/stylePacks.js'
import * as engine from '../src/engine/engine.js'
import { residence } from '../examples/spatial.mjs'
const key = 'birch/w0/floor/f0/apartment/a'
const treatments = ['ink', 'storybook', indigo, orchard]
function names(svg) {
  const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
  const targets = [...svg.matchAll(/(?:url\(#|href="#)([^")]+)/g)].map((m) => m[1])
  assert.equal(ids.length, new Set(ids).size)
  assert(targets.every((t) => ids.includes(t)))
  assert.doesNotMatch(svg, /undefined|NaN|Infinity|<script|href="(?!#)/)
  return ids
}
test('validated style data round trips through worker copies and preserves sparse overrides', () => {
  const source = {
    name: 'print',
    materials: { roof: 'crosshatch', wood: 'grain', wall: 'stipple' },
    outlines: { exterior: 2 },
    palette: { ink: '#143569' },
  }
  const style = defineStyle(source)
  source.palette.ink = '#FFFF00'
  assert.equal(style.palette.ink, '#143569')
  assert.deepEqual(engine.defineStyle(structuredClone(style)), style)
  assert.throws(() => (style.materials.wood = 'solid'))
  assert.throws(() => (style.outlines = {}))
  assert.throws(() => (style.palette.ink = '#aaaaaa'))
  assert.equal(defineStyle(style), style)
  assert(styles.includes('ink') && styles.includes('storybook'))
})
test('invalid paint values, unknown keys and unreadable text fail before projection cache commit', () => {
  const scene = createScene(residence())
  const svg = scene.render({ style: 'ink' })
  for (const rule of [
    { name: '99' },
    { name: '<#' },
    { base: 'odd' },
    { palette: { ink: '#ffffff' } },
    { palette: { paper: 'url(#ext)' } },
    { materials: { roof: 'bad' } },
    { materials: { roof: 'constructor' } },
    { palette: { roof: null } },
    { outlines: { interior: NaN } },
    { outlines: { exterior: 6 } },
    { materials: { paper: 'hatch' } },
    { shadows: 'maybe' },
    { custom: true },
    JSON.parse('{"__proto__":{}}'),
  ]) {
    assert.throws(() => scene.render({ style: { name: 'example', ...rule } }), /style/)
  }
  const x = { name: 'x' }
  Object.defineProperty(x, 'base', {
    get() {
      throw Error('getter called')
    },
  })
  assert.throws(() => defineStyle(x), /Invalid style/)
  assert.equal(scene.render({ style: 'ink' }), svg)
  assert.equal(scene.projectionStats().builds, 1)
})
test('site, physical floor and apartment retain anchors, overlays, clipping and hit regions', () => {
  const building = createScene(residence()),
    unit = building.openApartment(key)
  for (const [scene, views] of [
    [building, ['site', 'elevation', 'section', 'floor', 'exploded']],
    [unit, ['isometric', 'floor', 'section', 'cutaway']],
  ]) {
    const doc = scene.document()
    for (const view of views) {
      const options = { view, aggregate: 'individual', walls: 'low' }
      const base = scene.project(options)
      for (const style of treatments) {
        const p = scene.project({ ...options, style })
        names(p.svg)
        assert.deepEqual(
          [p.w, p.h, p.clusters, p.layers.overlay],
          [base.w, base.h, base.clusters, base.layers.overlay],
        )
        for (const a of doc.attachments) assert.deepEqual(p.point(a.anchor), base.point(a.anchor))
        for (const c of p.clusters) assert.deepEqual(p.hit(c.x, c.y), base.hit(c.x, c.y))
        for (let i = 1; i <= 5; i++)
          for (let j = 1; j <= 6; j++)
            assert.deepEqual(
              p.hit((i * p.w) / 6, (j * p.h) / 7),
              base.hit((i * p.w) / 6, (j * p.h) / 7),
            )
      }
    }
    assert.deepEqual(scene.document(), doc)
  }
})
test('ink prints black and white architecture while overlay colors remain independent', () => {
  const d = residence(),
    a = createScene(d)
  for (const scene of [a, a.openApartment(key), createScene(site([block('maple')]))]) {
    for (const view of scene === a ? ['site', 'floor', 'section'] : ['floor', 'section']) {
      const p = scene.project({ style: 'ink', view })
      for (const [, value] of p.layers.base.matchAll(
        /(?:fill|stroke|stop-color)="(#[\da-f]{6})"/gi,
      ))
        assert(['#ffffff', '#000000'].includes(value), value)
      if (p.clusters.length) assert.match(p.layers.overlay, /#116359/)
    }
  }
})
test('foreground contrast adapts for light and dark badges, callouts and icon paths', () => {
  const scene = createScene(residence())
  for (const type of ['badge', 'label', 'icon']) {
    const overlays = [{ attachment: 'L1', type, path: 'M1 1L4 5', text: 'Hi', fill: '#ffffaa' }]
    assert.match(scene.project({ overlays }).layers.overlay, /="black"/)
    overlays[0].fill = '#0a1937'
    assert.match(scene.project({ overlays }).layers.overlay, /="white"/)
  }
})
test('face cache survives alternating same-name palettes, transparent paper, prefixes and local edits', () => {
  const blue = defineStyle({
    name: 'desk',
    palette: { wood: '#2c5070' },
    materials: { wood: 'solid' },
  })
  const red = defineStyle({
    name: 'desk',
    palette: { wood: '#b93027' },
    materials: { wood: 'solid' },
  })
  const doc = apartment('family'),
    scene = unitScene(doc)
  const svg = (style, prefix) =>
    scene.render({ view: 'isometric', style, prefix, transparent: true })
  const first = svg(blue, 'a')
  assert.match(first, /#2c5070/)
  assert.doesNotMatch(first, /width="100%"/)
  assert.match(svg(red, 'a'), /#b93027/)
  assert.equal(svg(blue, 'a'), first)
  assert(!names(first).some((id) => names(svg(blue, 'b')).includes(id)))
  const next = scene.edit({ action: 'move', id: 'l0-s0-i0', x: 1.8 })
  const opts = { view: 'isometric', style: orchard, hiddenSurfaces: true }
  assert.equal(next.render(opts), unitScene(next.document()).render(opts))
})
test('envelope and solid site drawings retain roof measurements and embedded references', () => {
  const b = junction('cross'),
    d = site([b]),
    s = createScene(d)
  const { report, runs } = renderEnvelope(b)
  for (const style of treatments) {
    const p = renderEnvelope(b, { style })
    assert.deepEqual([p.report, p.runs], [report, runs])
    names(p.svg)
    const svg = s.render({ style, solid: true })
    names(svg)
    assert.equal(svg, createScene(d).render({ style: structuredClone(style), solid: true }))
  }
})
test('failed mounts and disposal leave no queued updates, listeners or channel subscriptions', () => {
  const host = new EventTarget()
  host.firstElementChild = { setAttribute() {} }
  host.querySelectorAll = () => []
  host.replaceChildren = () => {}
  const scene = createScene(residence()),
    markerChannel = createMarkerChannel(scene)
  let aborted
  const add = host.addEventListener.bind(host)
  host.addEventListener = (name, fn, opts) => {
    aborted = opts.signal
    add(name, fn, opts)
  }
  assert.throws(() => createViewer(host, scene, { markerChannel, style: 'unknown' }))
  assert(aborted.aborted)
  const v = createViewer(host, scene, { markerChannel, style: orchard })
  v.destroy()
  v.destroy()
  assert.equal(markerChannel.stats().subscribers, 0)
  assert.throws(() => v.queueOverlays([]), /disposed/)
  assert.throws(() => v.setScene(scene), /disposed/)
})
test('a maintenance event maps to an inherited marker and retains its latest state across themes', () => {
  const data = residence(),
    first = data.attachments[0]
  data.attachments = [{ ...first, id: 'work42', object: 'Maintenance ticket' }]
  data.overlays = [{ type: 'label', attachment: 'work42', text: 'Pending' }]
  const scene = createScene(data),
    channel = createMarkerChannel(scene)
  const hosts = [new EventTarget(), new EventTarget()]
  const views = hosts.map((h, i) => {
    h.firstElementChild = { setAttribute() {} }
    h.querySelectorAll = () => []
    h.replaceChildren = () => {}
    return createViewer(h, i ? scene.openApartment(key) : scene, { markerChannel: channel })
  })
  const event = { ticket: 42, assignee: 'Alex' }
  assert.throws(() => channel.patchMarkers([event]))
  channel.patchMarkers([
    { attachment: 'work' + event.ticket, text: 'Assigned to ' + event.assignee },
  ])
  for (const style of treatments)
    for (const view of views) {
      view.update({ style })
      assert.match(view.exportSVG(), /Assigned to Alex/)
    }
  for (const v of views) v.destroy()
  channel.destroy()
})
test('physical repaint reuses the camera and invalidates on geometry changes', () => {
  const doc = residence(),
    a = createScene(doc)
  for (const opts of [
    { view: 'floor' },
    { view: 'exploded', spread: 5 },
    { view: 'cutaway', rotation: 41, cut: 8 },
    { view: 'section', cores: false },
    { view: 'apartment', hiddenSurfaces: true, walls: 'low', furnished: false },
  ]) {
    const first = a.project(opts)
    const second = a.project({ ...opts, style: 'storybook' })
    assert.equal(first.point === second.point, false)
    assert.equal(first.floorFrame, second.floorFrame)
    assert.equal(second.svg, createScene(doc).render({ ...opts, style: 'storybook' }))
    assert.equal(
      a.render({ ...opts, style: 'ink', prefix: 'print' }),
      createScene(doc).render({ ...opts, style: 'ink', prefix: 'print' }),
    )
  }
})
