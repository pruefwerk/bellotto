import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSiteGeometryPreview, createScene, block, site } from '../src/index.js'
import { demo } from '../src/demo.js'

// Narrow host double for the generated SVG groups, focus and canvas data.
// Intentionally no dependency on a browser or external DOM implementation.
function surface() {
  const doc = {
    defaultView: { AbortController, CustomEvent, getComputedStyle: () => ({ position: 'static' }) },
  }
  const parse = (markup, node) => {
    for (const [, name, value] of markup.matchAll(/([\w-]+)="([^"]*)"/g))
      node.setAttribute(name, value)
    return node
  }
  class Element extends EventTarget {
    constructor(tag = 'div') {
      super()
      this.tag = tag
      this.children = []
      this.style = {}
      this.ownerDocument = doc
      this.dataset = {}
      this.attrs = {}
      this.clientWidth = 460
      this.clientHeight = 310
    }
    get firstElementChild() {
      return this.children[0] ?? null
    }
    get firstChild() {
      return this.firstElementChild
    }
    get nextSibling() {
      return this.parent.children[this.parent.children.indexOf(this) + 1] ?? null
    }
    append(n) {
      this.children.push(n)
      n.parent = this
    }
    replaceChildren(...ns) {
      this.children = []
      ns.forEach((n) => this.append(n))
    }
    insertBefore(n, b) {
      n.remove()
      if (!b) this.append(n)
      else {
        this.children.splice(this.children.indexOf(b), 0, n)
        n.parent = this
      }
    }
    replaceWith(n) {
      const p = this.parent
      p.children[p.children.indexOf(this)] = n
      n.parent = p
      this.parent = null
    }
    remove() {
      if (this.parent) {
        this.parent.children.splice(this.parent.children.indexOf(this), 1)
        this.parent = null
      }
    }
    focus() {
      doc.activeElement = this
    }
    contains(n) {
      return n === this || this.children.some((e) => e.contains(n))
    }
    setAttribute(k, v) {
      this.attrs[k] = v
      if (k.startsWith('data-')) this.dataset[k.slice(5)] = v
    }
    getAttribute(k) {
      return this.attrs[k]
    }
    removeAttribute(k) {
      delete this.attrs[k]
    }
    hasAttribute(k) {
      return Object.hasOwn(this.attrs, k)
    }
    querySelectorAll(selector) {
      const result = []
      const visit = (n) => {
        if (
          selector
            .split(',')
            .some(
              (s) =>
                s === n.tag ||
                s ===
                  '[data-' +
                    (n.dataset.element ? 'element' : n.dataset.attachments ? 'attachments' : '-') +
                    ']' ||
                (s === '[data-render-layer="' + n.dataset['render-layer'] + '"]' &&
                  n.dataset['render-layer']),
            )
        )
          result.push(n)
        n.children.forEach(visit)
      }
      this.children.forEach(visit)
      return result
    }
    querySelector(s) {
      return this.querySelectorAll(s)[0] ?? null
    }
    set innerHTML(markup) {
      this.markup = markup
      this.children = []
      if (markup.startsWith('<svg')) {
        const root = new Element('svg')
        this.append(root)
        for (const k of ['architecture', 'overlays'])
          root.append(parse('data-render-layer="' + k + '"', new Element('g')))
      } else if (markup.startsWith('<g '))
        this.append(parse(markup.split('>')[0], new Element('g')))
    }
    getContext(t) {
      return t === '2d'
        ? {
            createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
            putImageData: (im) => {
              this.pixels = im.data
            },
          }
        : null
    }
  }
  doc.createElement = (t) => new Element(t)
  doc.createElementNS = (_, t) => new Element(t)
  const host = new Element()
  return {
    host,
    doc,
    Element,
    pin: (id) =>
      host.querySelectorAll('[data-attachments]').find((n) => n.dataset.attachments === id),
  }
}
function fixed() {
  const d = demo()
  d.overlays = d.attachments.map((a) => ({ type: 'badge', attachment: a.id, text: a.id }))
  return d
}
test('hybrid viewer local edits, camera refit, marker identity, focus, sparse patches, canonical export and fallback', () => {
  const { host, doc, pin } = surface(),
    d = fixed(),
    v = createSiteGeometryPreview(host, d)
  v.setBackend('cpu')
  const a = pin('a'),
    b = pin('b'),
    coord = a.attrs.transform
  assert.equal(v.stats().backend, 'cpu-reference')
  b.focus()
  v.patchMarkers([{ attachment: 'd', text: '88' }])
  v.updateBuilding('west', { x: 4 })
  assert.deepEqual(v.stats().markerPass, { mode: 'local', projected: 1, moved: 1 })
  assert.equal(a, pin('a'))
  assert.equal(b, pin('b'))
  assert.equal(b, doc.activeElement)
  assert.notEqual(coord, a.attrs.transform)
  v.updateBuilding('west', { x: -20 })
  assert.equal(v.stats().markerPass.mode, 'camera')
  assert.equal(v.stats().markerPass.projected, 4)
  for (const rotation of [0, 5, 39.2, 90, 278, 359]) {
    v.render({ rotation })
    for (const item of d.attachments)
      assert.equal(
        pin(item.id).attrs.transform,
        'translate(' + v.point(item.anchor).join(' ') + ') scale(1)',
      )
  }
  const expected = v.document()
  assert.equal(expected.overlays[3].text, '88')
  assert.equal(expected.buildings[0].x, -20)
  const svg = createScene(expected).render({
    view: 'site',
    aggregate: 'individual',
    visibility: 'always',
    zoom: 1,
  })
  assert.equal(v.exportSVG(), svg)
  assert.equal(pin('a'), a)
  const previous = v.stats(),
    canvas = host.querySelector('canvas'),
    pixels = canvas.pixels
  assert.throws(() => v.updateBuilding('west', { wings: [] }))
  assert.equal(canvas.pixels, pixels)
  assert.deepEqual(v.stats(), previous)
  v.select('a')
  assert.equal(pin('a').attrs['aria-pressed'], 'true')
  v.select()
  v.setBackend('gpu')
  assert.equal(v.stats().state, 'fallback')
  assert.equal(v.exportSVG(), svg)
  v.updateBuilding('east', { y: 23 })
  assert.equal(v.document().buildings[3].y, 23)
  assert.equal(
    v.exportSVG(),
    createScene(v.document()).render({
      view: 'site',
      aggregate: 'individual',
      visibility: 'always',
      zoom: 1,
    }),
  )
  v.destroy()
  assert.equal(host.children.length, 0)
  assert.throws(() => v.updateBuilding('west', { x: 4 }), /disposed/)
})
test('outside-scope edits skip draws and dependent overlay plans preserve links, clustering and region dependencies', () => {
  const { host, pin } = surface(),
    d = fixed(),
    v = createSiteGeometryPreview(host, d)
  v.setBackend('cpu')
  v.render({ building: 'west' })
  const draws = v.stats().draws,
    a = pin('a')
  v.updateBuilding('north', { x: 55 })
  assert.equal(v.stats().draws, draws)
  assert.equal(v.stats().markerPass.mode, 'outside')
  assert.equal(pin('a'), a)
  assert.equal(v.point(d.attachments[1].anchor), null)
  v.render({ building: undefined })
  assert.ok(pin('b'))
  v.updateOverlays(demo().overlays)
  v.updateBuilding('north', { x: 49 })
  assert.equal(v.stats().markerPass.mode, 'plan')
  v.updateOverlays([{ type: 'region', element: 'west/w1/roof' }])
  assert.throws(
    () => v.updateBuilding('west', { wings: [d.buildings[0].wings[0]] }),
    /Unknown element/,
  )
  v.updateOverlays(d.overlays)
  v.setAggregation('proximity')
  v.render({ rotation: 29 })
  assert.equal(v.stats().markerPass.mode, 'plan')
  v.setAggregation('individual')
  v.render({ rotation: 70 })
  assert.equal(v.stats().markerPass.mode, 'camera')
  v.destroy()
})
test('standalone module, building controls, linked-floor refusal, undo, redo, site and SVG downloads under a simulated host', async () => {
  const html = readFileSync('dist/site-geometry-lab.html', 'utf8'),
    { doc, host, Element } = surface()
  const elements = Object.fromEntries(
    [...html.matchAll(/<(\w+) [^>]*?id="([^"]+)"/g)].map(([, tag, id]) => [id, new Element(tag)]),
  )
  elements.scene = host
  for (const [id, value] of Object.entries({
    preset: 'demo',
    backend: 'cpu',
    angle: '0',
    annotations: 'fixed',
    aggregate: 'individual',
  }))
    elements[id].value = value
  class Option extends Element {
    constructor(t, v) {
      super('option')
      this.textContent = t
      this.value = v
    }
  }
  for (const el of Object.values(elements))
    if (el.tag === 'select')
      el.replaceChildren = (...opts) => {
        el.options = opts
        el.value = opts[0]?.value
      }
  const downloads = []
  doc.getElementById = (id) => elements[id]
  doc.querySelectorAll = () => Object.values(elements)
  const create = doc.createElement
  doc.createElement = (t) => {
    const el = create(t)
    el.click = () => downloads.push([el.download, el.href])
    return el
  }
  const script = html.split('<script type="module">')[1].split('</script>')[0]
  const run = new Function(
    'document',
    'window',
    'Option',
    'URL',
    'setTimeout',
    'setInterval',
    'requestAnimationFrame',
    'globalThis',
    script + '\nreturn ()=>preview',
  )
  const view = run(
    doc,
    new EventTarget(),
    Option,
    { createObjectURL: (blob) => blob },
    () => {},
    () => {},
    (cb) => cb(),
    {},
  )
  const e = elements,
    apply = () => e.edit.onsubmit({ preventDefault() {} })
  assert.equal(view().stats().backend, 'cpu-reference')
  e.floors.value = 1
  apply()
  assert.equal(e.feedback.dataset.error, 'true')
  assert.equal(view().stats().lastEdit, undefined)
  e.floors.value = 4
  e.roof.value = 'green'
  e.east.value = 4
  apply()
  assert.equal(view().document().buildings[0].wings[0].roof, 'green')
  assert.equal(e.undo.disabled, false)
  e.undo.onclick()
  assert.equal(view().document().buildings[0].x, 3)
  e.redo.onclick()
  assert.equal(view().document().buildings[0].x, 4)
  e.update.onclick()
  e.save.onclick()
  e.export.onclick()
  assert.equal(downloads[0][0], 'site.json')
  assert.deepEqual(JSON.parse(await downloads[0][1].text()), view().document())
  assert.equal(downloads[1][0], 'site.svg')
  assert.equal(await downloads[1][1].text(), view().exportSVG())
  e.preset.value = 'junction'
  e.preset.onchange()
  assert.equal(e.undo.disabled, true)
  e.bearing.value = 11
  apply()
  assert.equal(view().document().buildings[0].rotation, 11)
  await e.bench.onclick()
  assert.equal(e.bench.disabled, false)
  assert.ok(e.time.textContent.endsWith(' ms'))
  view().destroy()
})
test('native wing artwork and rotated solid caches keep exact complete SVG while the edited building changes', () => {
  const { host } = surface(),
    d = fixed(),
    v = createSiteGeometryPreview(host, d)
  const exportCheck = () =>
    assert.equal(
      v.exportSVG(),
      createScene(v.document()).render({
        view: 'site',
        aggregate: 'individual',
        visibility: 'always',
        zoom: 1,
      }),
    )
  const initial = v.stats().architecture
  assert.equal(initial.wingBuilds, 10)
  v.updateBuilding('west', { x: 4 })
  assert.equal(v.stats().architecture.wingReuses, 8)
  assert.equal(v.stats().architecture.wingBuilds, 12)
  exportCheck()
  v.updateBuilding('west', { x: -18 })
  exportCheck()
  v.updateBuilding('east', { rotation: 76 })
  exportCheck()
  const before = v.stats().architecture
  v.setBackend('cpu')
  v.updateBuilding('west', { x: 8.5 })
  exportCheck()
  const after = v.stats().architecture
  assert.equal(after.solidBuilds - before.solidBuilds, 1)
  // Only east needs the solid pass. Other buildings keep their detailed artwork.
  assert.equal(after.solidReuses - before.solidReuses, 1)
  assert.ok(after.wingReuses + after.wingBuilds > before.wingReuses + before.wingBuilds)
  v.setBackend('svg')
  v.updateBuilding('east', { rotation: 90 })
  exportCheck()
  v.destroy()
})
test('400-building hybrid edit updates only eight markers on a fixed camera, then all visible markers when it moves', () => {
  const { host, pin } = surface()
  const d = site(
    Array.from({ length: 400 }, (_, i) =>
      block('b' + i, 'rectangle', {
        x: (i % 20) * 32,
        y: Math.floor(i / 20) * 23,
        floors: 2,
        roof: 'gabled',
      }),
    ),
  )
  d.attachments = d.buildings.flatMap((b) =>
    Array.from({ length: 8 }, (_, j) => ({
      id: b.id + 'a' + j,
      object: b.name + ' / ' + (j + 1),
      anchor: {
        element: b.id + '/w0/roof',
        mode: 'surface',
        u: ((j % 4) + 0.5) / 4,
        v: (Math.floor(j / 4) + 0.5) / 2,
      },
    })),
  )
  d.overlays = d.attachments.map((a) => ({ type: 'badge', attachment: a.id, text: '12' }))
  const v = createSiteGeometryPreview(host, d)
  v.setBackend('cpu')
  const stable = pin('b399a7'),
    mobile = pin('b210a1'),
    old = mobile.attrs.transform
  const stats = v.stats()
  v.updateBuilding('b210', { x: 323 })
  assert.equal(v.stats().architecture.solidBuilds - stats.architecture.solidBuilds, 1)
  assert.deepEqual(v.stats().markerPass, { mode: 'local', projected: 8, moved: 8 })
  assert.equal(pin('b399a7'), stable)
  assert.equal(pin('b210a1'), mobile)
  assert.notEqual(mobile.attrs.transform, old)
  v.render({ rotation: 31 })
  assert.equal(v.stats().markerPass.projected, 3200)
  assert.equal(pin('b399a7'), stable)
  assert.equal(v.stats().retained.replaced, stats.retained.replaced)
  assert.equal(v.stats().backend, 'cpu-reference')
  v.destroy()
})
test('direct CPU start defers SVG artwork until export and explicit GPU refusal starts in native SVG', () => {
  const { host } = surface(),
    d = fixed()
  const v = createSiteGeometryPreview(host, d, { initialBackend: 'cpu' })
  assert.equal(v.stats().architecture.wingBuilds, 0)
  assert.equal(v.stats().architecture.solidBuilds, 4)
  assert.equal(v.stats().backend, 'cpu-reference')
  v.updateBuilding('west', { x: 4 })
  assert.equal(v.stats().architecture.wingBuilds, 0)
  assert.equal(
    v.exportSVG(),
    createScene(v.document()).render({
      aggregate: 'individual',
      view: 'site',
      visibility: 'always',
    }),
  )
  assert.equal(v.stats().architecture.wingBuilds, 10)
  v.destroy()
  const fallback = createSiteGeometryPreview(host, d, { initialBackend: 'gpu' })
  assert.equal(fallback.stats().backend, 'svg')
  assert.equal(fallback.stats().state, 'fallback')
  assert.ok(fallback.exportSVG().startsWith('<svg'))
  fallback.destroy()
})

import { apartment, unitScene, createGeometryPreview } from '../src/index.js'
test('apartment preview uses CSS pixel picking, preserves overlay anchors and exports an unselected drawing', () => {
  const d = apartment('family', { balcony: 'corner', rail: 'glass' }),
    item = d.levels[0].spaces[1].items[0]
  const anchor = { element: item.id, mode: 'surface', u: 0.5, v: 0.5 }
  d.attachments = [{ id: 'sample', object: 'furniture', anchor }]
  d.overlays = [{ type: 'badge', text: 'F', attachment: 'sample' }]
  for (const backend of ['svg', 'cpu', 'gpu']) {
    const { host } = surface()
    host.clientWidth = 750
    host.clientHeight = 311
    const p = createGeometryPreview(host, d, { initialBackend: backend })
    assert.equal(p.stats().backend, backend === 'cpu' ? 'cpu-reference' : 'svg')
    if (backend === 'gpu') assert.equal(p.stats().state, 'fallback')
    const before = p.exportSVG(),
      pos = p.point(anchor)
    p.select(item.id)
    assert.deepEqual(p.hit(...pos), { attachments: ['sample'] })
    assert.equal(p.exportSVG(), before)
    assert.equal(p.hit(-100, -100), null)
    assert.throws(() => p.edit({ action: 'move', id: item.id, x: -5 }))
    assert.equal(p.stats().lastEdit, undefined)
    const receipt = p.edit({ action: 'move', id: item.id, x: item.x + 0.05 })
    assert.equal(receipt.revision, 1)
    assert.notDeepEqual(p.point(anchor), pos)
    assert.deepEqual(p.hit(...p.point(anchor)), { attachments: ['sample'] })
    const exact = () =>
      unitScene(p.document()).render({
        view: 'isometric',
        walls: 'low',
        furnished: true,
        rotation: 0,
        style: 'siteframe',
      })
    assert.equal(p.exportSVG(), exact())
    if (backend === 'cpu') {
      assert.equal(receipt.rebuiltChunks, 1)
      const draws = p.stats().draws
      p.edit({ action: 'finish', id: 'l0-hall', name: 'Gallery' })
      assert.equal(p.stats().draws, draws)
      p.select()
      assert.equal(p.stats().draws, draws)
    }
    p.setBackend('svg')
    assert.equal(p.exportSVG(), exact())
    p.destroy()
    assert.throws(() => p.edit({ action: 'remove', id: item.id }))
  }
})
test('upper floor anchors and foreground object picking agree with the rendered view', () => {
  const d = apartment('maisonette'),
    [low, up] = d.levels
  const item = up.spaces.flatMap((s) => s.items ?? [])[0]
  const anchor = { element: item.id, mode: 'surface', u: 0.5, v: 0.5 }
  for (const backend of ['cpu', 'svg']) {
    const { host } = surface()
    const p = createGeometryPreview(host, d, { initialBackend: backend })
    assert.equal(p.point(anchor), null)
    const initial = p.stats().draws,
      svg = p.exportSVG()
    p.edit({ action: 'move', id: item.id, rotation: item.rotation + 180 })
    assert.equal(p.exportSVG(), svg)
    assert.equal(p.stats().draws, initial)
    p.render({ floor: up.id, walls: 'off' })
    assert.equal(p.point({ element: low.spaces[0].id }), null)
    assert.deepEqual(p.hit(...p.point(anchor)), { element: item.id })
    p.select(item.id)
    p.edit({ action: 'remove', id: item.id })
    assert.equal(p.stats().selected, undefined)
    assert.throws(() => p.point(anchor))
    p.destroy()
  }
})
test('apartment geometry lab exercises renderer changes, selection, editing, history and both download payloads under a simulated host', async () => {
  const html = readFileSync('dist/geometry-lab.html', 'utf8'),
    { doc, host, Element } = surface()
  const e = Object.fromEntries(
    [...html.matchAll(/<(\w+) [^>]*?id="([^"]+)"/g)].map(([, tag, id]) => [id, new Element(tag)]),
  )
  e.scene = host
  for (const [id, value] of Object.entries({
    graphics: 'svg',
    angle: '0',
    walls: 'low',
    view: 'isometric',
  }))
    e[id].value = value
  e.furnished.checked = true
  e.split.checked = true
  class Option extends Element {
    constructor(t, v) {
      super('option')
      this.textContent = t
      this.value = v
    }
  }
  const downloads = []
  doc.getElementById = (id) => e[id]
  doc.querySelectorAll = () => Object.values(e)
  const create = doc.createElement
  doc.createElement = (t) => {
    const el = create(t)
    el.click = () => downloads.push([el.download, el.href])
    return el
  }
  const script = html.split('<script type="module">')[1].split('</script>')[0]
  const run = new Function(
    'document',
    'window',
    'Option',
    'URL',
    'setTimeout',
    'setInterval',
    'requestAnimationFrame',
    script + '\nreturn ()=>preview',
  )
  const view = run(
    doc,
    new EventTarget(),
    Option,
    { createObjectURL: (blob) => blob },
    () => {},
    () => {},
    (cb) => cb(),
  )
  const before = view().document()
  assert.equal(e.item.value, 'l0-s0-i0')
  assert.ok(e.planView.firstElementChild)
  assert.equal(e.plan.hidden, false)
  const keyboard = (key, shiftKey = false) =>
    e.planView.onkeydown({ key, shiftKey, preventDefault() {} })
  keyboard('ArrowRight', true)
  assert.equal(+e.x.value, 1.76)
  e.undo.onclick()
  assert.deepEqual(view().document(), before)
  const pointer = e.planView
  pointer.setPointerCapture = (id) => {
    pointer.active = id
  }
  pointer.hasPointerCapture = (id) => pointer.active === id
  pointer.releasePointerCapture = () => {
    pointer.active = null
  }
  const svg = pointer.firstElementChild
  svg.createSVGPoint = () => ({
    matrixTransform() {
      return this
    },
  })
  svg.getScreenCTM = () => ({ inverse: () => ({}) })
  const [x, y] = view().plan().point({ element: 'l0-s0-i0' })
  const drag = (dx, cancel = false) => {
    const event = { pointerId: 7, button: 0, clientX: x, clientY: y }
    pointer.onpointerdown(event)
    assert.equal(pointer.active, 7)
    pointer.onpointermove({ ...event, clientX: x + dx })
    if (cancel) pointer.onpointercancel(event)
    else pointer.onpointerup(event)
    assert.equal(pointer.active, null)
  }
  drag(7.2, true)
  assert.deepEqual(view().document(), before)
  drag(7.2)
  assert.equal(+e.x.value, 1.85)
  e.undo.onclick()
  assert.deepEqual(view().document(), before)
  drag(-700)
  assert.deepEqual(view().document(), before)
  assert.equal(e.feedback.dataset.error, 'true')
  e.theme.value = 'blueprint'
  e.theme.onchange()
  assert.equal(view().stats().style, 'blueprint')
  assert.ok(view().plan().svg.includes('1 m'))
  e.savePlan.onclick()
  const [name, blob] = downloads.pop()
  assert.equal(name, 'apartment-plan.svg')
  assert.equal(
    await blob.text(),
    unitScene(before).render({ view: 'floor', style: 'blueprint', labelPlacement: 'clear' }),
  )
  e.split.checked = false
  e.split.onchange()
  assert.equal(e.plan.hidden, true)
  e.theme.value = 'siteframe'
  e.theme.onchange()
  e.split.checked = true
  e.split.onchange()
  e.xp.onclick()
  assert.match(e.changes.textContent, /319 SVG groups retained/)
  e.undo.onclick()
  assert.deepEqual(view().document(), before)
  e.graphics.value = 'cpu'
  e.graphics.onchange()
  e.xp.onclick()
  assert.equal(view().stats().lastEdit.rebuiltChunks, 1)
  assert.equal(view().stats().lastEdit.changedBytes, 6048)
  const after = view().document()
  assert.notDeepEqual(before, after)
  e.undo.onclick()
  assert.deepEqual(view().document(), before)
  e.redo.onclick()
  assert.deepEqual(view().document(), after)
  for (const k of ['x', 'y', 'width', 'depth', 'height', 'rotation'])
    e[k].valueAsNumber = +e[k].value
  e.x.valueAsNumber = -20
  e.edit.onsubmit({ preventDefault() {} })
  assert.equal(e.feedback.dataset.error, 'true')
  assert.deepEqual(view().document(), after)
  e.room.value = 'l0-outside'
  e.room.onchange()
  e.rail.value = 'metal'
  e.rail.onchange()
  assert.equal(
    view()
      .document()
      .levels[0].spaces.find((r) => r.kind === 'balcony').rail,
    'metal',
  )
  e.ceiling.valueAsNumber = 3.12
  e.ceiling.onchange()
  assert.equal(view().document().levels[0].height, 3.12)
  e.turn.onclick()
  assert.equal(e.degrees.textContent, '30°')
  e.graphics.value = 'gpu'
  e.graphics.onchange()
  assert.match(e.status.textContent, /fallback/)
  e.graphics.value = 'svg'
  e.graphics.onchange()
  e.save.onclick()
  e.export.onclick()
  assert.deepEqual(JSON.parse(await downloads[0][1].text()), view().document())
  assert.equal(await downloads[1][1].text(), view().exportSVG())
  e.template.value = 'maisonette'
  e.template.onchange()
  assert.equal(e.undo.disabled, true)
  e.level.value = 'l1'
  e.level.onchange()
  e.xp.onclick()
  assert.equal(view().stats().lastEdit?.floor, 'l1')
  await e.bench.onclick()
  assert.match(e.time.textContent, / ms$/)
  view().destroy()
})
test('site editor reuses the exterior for interior edits and updates wing artwork from validated inputs', () => {
  const { host } = surface(),
    d = JSON.parse(readFileSync('examples/linked.json')),
    id = Object.keys(d.interiors)[0]
  const p = createSiteGeometryPreview(host, d, { initialBackend: 'cpu' }),
    stats = p.stats(),
    doc = p.openApartment(id).document()
  const i = doc.levels[0].spaces.flatMap((r) => r.items ?? [])[0]
  p.editApartment(id, { action: 'move', id: i.id, rotation: i.rotation + 180 })
  p.updateRoom('home', 'w0', 'f0', 'r0-0', { name: 'Living area' })
  p.updateFloor('home', 'w0', 'f0', { name: 'Entry' })
  assert.equal(p.stats().draws, stats.draws)
  assert.deepEqual(p.document().interiors[id], p.openApartment(id).document())
  p.setBackend('svg')
  const expected = () =>
    createScene(p.document()).render({
      view: 'site',
      aggregate: 'individual',
      visibility: 'always',
      zoom: 1,
    })
  assert.equal(p.exportSVG(), expected())
  const b = p.document().buildings[0],
    w = b.wings[0]
  p.updateWing(b.id, w.id, { roof: w.roof === 'flat' ? 'gabled' : 'flat' })
  assert.equal(p.exportSVG(), expected())
  p.destroy()
})
test('native structural reconciliation retains unaffected SVG nodes and exact painter sequence across edits', () => {
  const { host } = surface(),
    d = apartment('family', { balcony: 'corner', rail: 'glass' })
  const p = createGeometryPreview(host, d)
  const root = host.firstElementChild,
    base = host.querySelector('[data-render-layer="architecture"]')
  const initial = base.children.slice(),
    i = d.levels[0].spaces[1].items[0]
  const checkBase = (extra = {}) => {
    const opts = {
      view: 'isometric',
      walls: 'low',
      furnished: true,
      rotation: 0,
      style: 'siteframe',
      ...extra,
    }
    assert.equal(
      base.children.map((n) => n.markup).join(''),
      unitScene(p.document()).project(opts).layers.base,
    )
  }
  checkBase()
  p.edit({ action: 'move', id: i.id, x: i.x + 0.05 })
  assert.equal(host.firstElementChild, root)
  assert.equal(host.querySelector('[data-render-layer="architecture"]'), base)
  assert.equal(base.children[2], initial[2])
  const stats = p.stats().retained
  assert.ok(stats.baseRetained > 100 && stats.baseInserted > 0)
  assert.equal(stats.baseRetained, base.children.filter((n) => initial.includes(n)).length)
  checkBase()
  p.select(i.id)
  checkBase({ selected: i.id })
  p.select()
  p.edit({ action: 'remove', id: i.id })
  checkBase()
  p.edit({ action: 'place', id: 'l0-n0', item: i })
  checkBase()
  p.render({ furnished: false })
  checkBase({ furnished: false })
  p.destroy()
})
test('hidden fixture lifecycle invalidates lookups without drawing and releasing a depth view stops eager mesh work', () => {
  const d = apartment('maisonette'),
    [low, up] = d.levels
  const item = up.spaces.flatMap((s) => s.items ?? [])[0]
  const { host } = surface(),
    p = createGeometryPreview(host, d)
  p.edit({ action: 'remove', id: item.id })
  assert.throws(() => p.point({ element: item.id }), /Unknown element/)
  const replacement = { ...item, id: 'replacement' }
  p.edit({
    action: 'place',
    id: up.spaces.find((r) => r.items?.includes(item)).id,
    item: replacement,
  })
  assert.equal(p.point({ element: 'replacement' }), null)
  p.setBackend('cpu')
  p.render({ floor: up.id })
  assert.ok(p.point({ element: 'replacement' }))
  p.render({ floor: undefined })
  assert.equal(p.point({ element: 'replacement' }), null)
  assert.ok(p.point({ element: low.spaces[0].id }))
  p.setBackend('svg')
  const before = p.stats().mesh
  const receipt = p.edit({ action: 'levelHeight', id: low.id, height: 3.1 })
  assert.equal(receipt.activeFloor, undefined)
  assert.deepEqual(p.stats().mesh, before)
  p.destroy()
})
test('linked plan and selected style track committed state on every backend', () => {
  const d = apartment('family', { balcony: 'corner', rail: 'glass' })
  for (const initialBackend of ['cpu', 'svg', 'gpu']) {
    const { host } = surface(),
      p = createGeometryPreview(host, d, { initialBackend })
    const id = 'l0-s0-i0'
    p.select(id)
    const draws = p.stats().draws
    p.render({ style: 'graphite' })
    assert.equal(p.stats().draws, draws)
    assert.throws(() => p.render({ style: 'unknown' }))
    assert.equal(p.stats().style, 'graphite')
    const before = p.plan()
    const original = before.point({ element: id })
    const change = p.edit({ action: 'move', id, x: 1.8 })
    assert.equal(change.validation.scope, 'fixture')
    const after = p.plan()
    assert.deepEqual(before.point({ element: id }), original)
    const pos = after.point({ element: id })
    assert.notDeepEqual(pos, original)
    assert.deepEqual(after.hit(...pos), { element: id })
    assert.ok(Math.abs(after.unproject(id, ...pos)[0] - 1.8) < 0.0001)
    assert.equal(
      p.plan({ selection: false }).svg,
      unitScene(p.document()).render({ view: 'floor', style: 'graphite', labelPlacement: 'clear' }),
    )
    assert.equal(
      p.exportSVG(),
      unitScene(p.document()).render({ view: 'isometric', style: 'graphite', walls: 'low' }),
    )
    p.destroy()
    assert.throws(() => p.plan(), /disposed/)
  }
})

test('automatic graphics selection falls back when WebGL is unavailable and preserves all exports', () => {
  const { host } = surface()
  for (const p of [
    () => createGeometryPreview(host, apartment('studio')),
    () => createSiteGeometryPreview(host, fixed()),
  ]) {
    const v = p(),
      svg = v.exportSVG()
    v.setBackend('auto')
    assert.equal(v.stats().requested, 'auto')
    assert.equal(v.stats().backend, 'svg')
    assert.equal(v.stats().state, 'fallback')
    assert.equal(v.exportSVG(), svg)
    v.setBackend('cpu')
    assert.equal(v.stats().backend, 'cpu-reference')
    v.setBackend('auto')
    assert.equal(v.stats().backend, 'svg')
    v.setBackend('svg')
    assert.equal(v.stats().state, 'ready')
    v.destroy()
  }
})

test('apartment detail reflects live preview marker patches and replacement overlays', () => {
  const d = JSON.parse(readFileSync('examples/courtyard.json')),
    key = Object.keys(d.interiors)[0]
  const view = createSiteGeometryPreview(surface().host, d, { initialBackend: 'cpu' })
  const before = view.openApartment(key)
  assert.equal(before, view.openApartment(key))
  view.patchMarkers([{ attachment: 'L1', text: '28', fill: '#b32a40' }])
  const refreshed = view.openApartment(key)
  assert.equal(refreshed.document().overlays.find((o) => o.attachment === 'L1').text, '28')
  assert.notEqual(before.document().overlays.find((o) => o.attachment === 'L1').text, '28')
  assert.match(refreshed.render(), /#b32a40/)
  view.updateOverlays([
    { type: 'marker', attachment: 'B1' },
    { type: 'marker', attachment: 'L2' },
  ])
  assert.deepEqual(
    view
      .openApartment(key)
      .project()
      .clusters.map((m) => m.ids),
    [['B1']],
  )
  assert.deepEqual(
    view.openApartment(key, { inherit: false }).document(),
    view.document().interiors[key],
  )
  view.destroy()
  assert.throws(() => view.openApartment(key), /disposed/)
})

test('site and apartment previews share telemetry without rebuilding CPU meshes', async () => {
  const { createMarkerChannel } = await import('../src/index.js')
  const d = JSON.parse(readFileSync('examples/courtyard.json')),
    key = Object.keys(d.interiors)[0]
  const markerChannel = createMarkerChannel(d),
    opts = { markerChannel, initialBackend: 'cpu' }
  const site = createSiteGeometryPreview(surface().host, d, opts)
  const doc = site.openApartment(key).document()
  const iso = createGeometryPreview(surface().host, doc, opts)
  const svg = createGeometryPreview(surface().host, doc, { ...opts, initialBackend: 'svg' })
  const before = [site.stats().draws, iso.stats().draws, svg.stats().retained.baseCommits]
  site.patchMarkers([{ attachment: 'L1', text: '17°', fill: '#482864' }])
  for (const v of [iso, svg]) {
    assert.match(v.exportSVG(), /#482864/)
    assert.match(v.plan().svg, /17°/)
    assert.equal(v.document().overlays.find((o) => o.attachment === 'L1').text, '17°')
  }
  markerChannel.patchMarkers([{ attachment: 'L1', text: '19°' }])
  assert.match(site.exportSVG(), /19°/)
  assert.match(iso.plan().svg, /19°/)
  assert.deepEqual(
    [site.stats().draws, iso.stats().draws, svg.stats().retained.baseCommits],
    before,
  )
  assert.equal(markerChannel.stats().subscribers, 3)
  site.destroy()
  iso.destroy()
  svg.destroy()
  assert.equal(markerChannel.stats().subscribers, 0)
})

test('style-only edits preserve CPU geometry and update SVG exports across both previews', () => {
  const { host } = surface(),
    d = fixed(),
    siteView = createSiteGeometryPreview(host, d, { initialBackend: 'cpu' })
  const flat = createGeometryPreview(surface().host, apartment('family'), { initialBackend: 'cpu' })
  for (const view of [siteView, flat]) {
    const draws = view.stats().draws
    for (const style of [
      'ink',
      'storybook',
      { name: 'orchard', base: 'storybook', palette: { roof: '#512735' } },
    ]) {
      view.render({ style })
      assert.equal(view.stats().draws, draws)
      assert.match(view.exportSVG(), /<pattern /)
    }
    const last = view.exportSVG()
    assert.throws(() => view.render({ style: { name: 'bad', palette: { roof: 'wrong' } } }))
    assert.equal(view.exportSVG(), last)
    view.setBackend('svg')
    assert.equal(view.exportSVG(), last)
    view.destroy()
  }
})
