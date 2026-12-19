import test from 'node:test'
import assert from 'node:assert/strict'
import { createScene, createMarkerChannel } from '../src/index.js'
import { compileTour } from '../src/tour/tourPlan.js'
import { tourMarkers } from '../src/tour/tourMarkers.js'
import { residence } from '../examples/spatial.mjs'
import { tourHouse } from '../examples/tourHouse.mjs'

const reading = { attachment: 'L1', text: '21.6 °C', fill: '#234567' }

test('Site, apartment snapshot and editable unit isolate identical local geometry and attachment IDs', () => {
  const doc = residence(),
    [a, b] = Object.keys(doc.interiors)
  const unit = doc.interiors[a]
  unit.attachments.push({ id: 'L1', object: 'Local fixture', anchor: { element: 'l0-n0-i0' } })
  unit.overlays.push({ type: 'badge', attachment: 'L1', text: 'local' })
  doc.buildings[0].rotation = 17
  const scene = createScene(doc),
    channel = createMarkerChannel(scene)
  const plan = compileTour(scene)
  const [outside, first, second] = plan.scopes
  const opened = scene.openApartment(a)
  const alias = opened.document().attachments.find((r) => r.siteAttachmentId === 'L1').id
  assert.notEqual(alias, 'L1')
  let updates = 0
  const site = tourMarkers(plan, channel, () => updates++)
  const child = compileTour(opened),
    raw = compileTour(scene.openApartment(a, { inherit: false }))
  const snapshot = tourMarkers(child, channel),
    editable = tourMarkers(raw, channel)
  for (const view of [site, snapshot, editable]) {
    view.start()
    view.start()
  }
  assert.equal(channel.stats().subscribers, 2)
  assert.deepEqual(site.list(outside), [])
  const untouched = site.list(second)
  assert.equal(untouched.find((t) => t.attachment === 'L2').room, b + '/unit/l0-s0')
  channel.patchMarkers([reading, { attachment: 'B1', text: 'Occupied' }])
  assert.equal(updates, 1)
  assert.deepEqual(site.list(second), untouched)
  const values = site.list(first)
  const changed = values.find((t) => t.attachment === 'L1')
  assert.equal(changed.text, reading.text)
  assert.equal(changed.fill, reading.fill)
  assert.equal(changed.room, a + '/unit/l0-s0')
  assert.deepEqual(changed.point, scene.resolve(doc.attachments[0].anchor).position)
  const local = values.find((t) => t.attachment === a + '/attachment/L1')
  assert.equal(local.text, 'local')
  assert.equal(local.room, a + '/unit/l0-n0')
  const inherited = () => snapshot.list(child.scopes[0]).find((t) => t.attachment === alias)
  assert.equal(inherited().text, reading.text)
  assert.deepEqual(
    inherited().point,
    opened.resolve({ element: 'l0-s0', mode: 'named', name: 'ceiling-center' }).position,
  )
  assert.deepEqual(
    editable.list(raw.scopes[0]).map((t) => t.text),
    ['local'],
  )
  assert.deepEqual(opened.document(), child.document)
  assert.deepEqual(scene.document(), plan.document)
  snapshot.close()
  channel.patchMarkers([{ attachment: 'L1', text: 'Service due' }])
  assert.equal(inherited().text, reading.text)
  const reopened = tourMarkers(child, channel)
  assert.equal(
    reopened.list(child.scopes[0]).find((t) => t.attachment === alias).text,
    'Service due',
  )
  for (const view of [site, snapshot, editable, reopened]) {
    view.close()
    view.close()
  }
  assert.equal(channel.stats().subscribers, 0)
})

test('Marker updates are atomic, retain presentation fields and do not resurrect hidden overlays', () => {
  const doc = residence()
  doc.overlays[0] = { type: 'icon', attachment: 'L1', path: 'M 0 0 L 1 1' }
  doc.overlays[1].hidden = true
  doc.overlays.push({ type: 'badge', attachment: 'L1', priority: -1, text: 'secondary' })
  const channel = createMarkerChannel(doc),
    plan = compileTour(doc)
  let calls = 0
  const markers = tourMarkers(plan, channel, () => calls++)
  const list = () => markers.list(plan.scopes[1])
  channel.patchMarkers([reading])
  markers.start()
  assert.equal(list()[0].text, reading.text)
  assert.equal(list().length, 2)
  const before = list()
  for (const bad of [
    reading,
    { attachment: 'K1', text: '\u0000' },
    { attachment: 'K1', fill: 'bad' },
    { attachment: 'K1', anchor: {} },
    { attachment: 'unknown', text: 'absent' },
  ]) {
    assert.throws(() => channel.patchMarkers([{ attachment: 'L1', text: 'replacement' }, bad]))
    assert.deepEqual(list(), before)
  }
  assert.equal(channel.stats().revision, 1)
  assert.equal(calls, 0)
  const path = 'M 0 0 L 4 2'
  channel.patchMarkers([
    { attachment: 'L1', path },
    { attachment: 'K1', text: 'hidden' },
  ])
  assert.equal(calls, 1)
  assert.equal(list()[0].path, path)
  assert.equal(list()[0].fill, reading.fill)
  assert.equal(list().length, 2)
  markers.close()
  assert.equal(channel.stats().subscribers, 0)
})

test('A mismatched or disposed channel cannot replace a live binding', () => {
  const doc = residence()
  const plan = compileTour(doc)
  const channel = createMarkerChannel(doc)
  const live = tourMarkers(plan, channel)
  live.start()
  doc.attachments[0].object = 'Different appliance'
  assert.throws(() => tourMarkers(compileTour(doc), channel), /does not match/)
  assert.equal(channel.stats().subscribers, 1)
  channel.patchMarkers([reading])
  assert.equal(live.list(plan.scopes[1])[0].text, reading.text)
  channel.destroy()
  assert.throws(() => tourMarkers(plan, channel), /does not match/)
  live.close()
  assert.equal(channel.stats().subscribers, 0)
})

test('A fixture mounted on a bare attachment gets a live presentation without altering the model', () => {
  const plan = compileTour(tourHouse()),
    channel = createMarkerChannel(plan.document)
  const markers = tourMarkers(plan, channel)
  markers.start()
  channel.patchMarkers([{ attachment: 'table', text: 'Reserved' }])
  const scope = plan.scopes[1]
  const table = markers.list(scope).find((t) => t.attachment === 'table')
  assert.equal(table.element, scope.prefix + 'oakTable')
  assert.equal(table.room, scope.prefix + 'l0-s1')
  assert.equal(table.text, 'Reserved')
  assert.equal(plan.document.overlays.length, 0)
  markers.close()
})

test('Replacing a scene re-resolves the moved anchor and preserves the retained site reading', () => {
  const site = createScene(tourHouse())
  const channel = createMarkerChannel(site)
  const before = compileTour(site)
  const first = tourMarkers(before, channel)
  first.start()
  const ref = before.document.attachments.find((a) => a.id === 'lounge')
  const anchor = { ...ref.anchor, name: 'ceiling-center' }
  const replacement = site.move(ref.id, anchor)
  const after = compileTour(replacement, { revision: 1 })
  channel.patchMarkers([{ attachment: ref.id, text: 'Available' }])
  const next = tourMarkers(after, channel)
  first.close()
  next.start()
  assert.equal(channel.stats().subscribers, 1)
  const entry = next.list(after.scopes[1]).find((t) => t.attachment === ref.id)
  assert.equal(entry.text, 'Available')
  assert.deepEqual(entry.point, replacement.resolve(anchor).position)
  assert.notDeepEqual(entry.point, site.resolve(ref.anchor).position)
  entry.point[0] += 100
  assert.deepEqual(next.list(after.scopes[1])[0].point, replacement.resolve(anchor).position)
  next.close()
  assert.equal(channel.stats().subscribers, 0)
})
