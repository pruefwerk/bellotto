import test from 'node:test'
import assert from 'node:assert/strict'
import { createMarkerChannel, createScene, createViewer } from '../src/index.js'
import { createMarkerChannel as engineChannel } from '../src/engine/engine.js'
import { residence } from '../examples/spatial.mjs'
const key = 'birch/w0/floor/f0/apartment/a',
  key2 = key.replace('/f0/', '/f1/')
function host() {
  const h = new EventTarget()
  h.firstElementChild = { setAttribute() {} }
  h.querySelectorAll = () => []
  h.replaceChildren = () => {}
  return h
}
const first = { attachment: 'L1', fill: '#334455', text: '24°' }

test('one validated publication per matching subscriber, idempotent repeats, immutable snapshots', () => {
  const d = residence(),
    original = structuredClone(d)
  for (const make of [createMarkerChannel, engineChannel]) {
    const c = make(d),
      seen = []
    const stop = c.subscribe(['L1', 'L1', 'B1'], (batch) => seen.push(batch))
    c.patchMarkers([first, { attachment: 'L2', text: '15°' }, { attachment: 'B1', text: '10°' }])
    assert.deepEqual(
      seen.map((r) => r.map((a) => a.attachment)),
      [['L1', 'B1']],
    )
    assert.throws(() => {
      seen[0][0].text = 'corrupt'
    })
    c.patchMarkers([first])
    assert.equal(seen.length, 1)
    c.patchMarkers([{ attachment: 'L1', fill: '#dd3322' }])
    assert.equal(c.get('L1').text, first.text)
    assert.equal(c.get('L1').fill, '#dd3322')
    stop()
    stop()
    c.patchMarkers([first])
    assert.equal(seen.length, 2)
    assert.deepEqual(c.stats(), { subscribers: 0, retained: 3, revision: 3, disposed: false })
    c.destroy()
    c.destroy()
    assert.equal(c.get('L1'), undefined)
    assert.throws(() => c.patchMarkers([first]), /disposed/)
    assert.deepEqual(d, original)
  }
})
test('invalid input cannot partially publish a batch', () => {
  const c = createMarkerChannel(residence()),
    events = []
  c.subscribe(['L1'], (r) => events.push(r))
  for (const bad of [
    { attachment: 'other', text: 'X' },
    first,
    { attachment: 'L2', fill: 'red' },
    { attachment: 'B1', text: '\u0000' },
    { attachment: 'L2', path: '<invalid>' },
    { attachment: 'K1', anchor: {} },
  ]) {
    assert.throws(() => c.patchMarkers([first, bad]))
    assert.equal(c.stats().revision, 0)
    assert.equal(c.get('L1'), undefined)
  }
  assert.deepEqual(events, [])
})
test('failing or recursive listeners do not block healthy viewers', () => {
  const c = createMarkerChannel(residence()),
    events = []
  const stop = c.subscribe(['L1'], () => c.patchMarkers([first]))
  c.subscribe(['L1'], (r) => events.push(r))
  assert.throws(() => c.patchMarkers([first]), AggregateError)
  assert.deepEqual(events, [[first]])
  stop()
  c.patchMarkers([{ attachment: 'L1', text: '22°' }])
  assert.equal(events.length, 2)
})
test('connected views propagate in both directions, scene replacements detach prior subscriptions', () => {
  const s = createScene(residence()),
    c = createMarkerChannel(s),
    opts = { markerChannel: c, aggregate: 'individual' }
  const [owner, one, two, independent] = [host(), host(), host(), host()]
  const a = createViewer(owner, s, opts),
    b = createViewer(one, s.openApartment(key), opts)
  const v = createViewer(two, s.openApartment(key2), opts)
  const w = createViewer(independent, s.openApartment(key))
  a.patchMarkers([first])
  assert.match(one.innerHTML, /#334455/)
  assert.doesNotMatch(two.innerHTML, /#334455/)
  assert.doesNotMatch(independent.innerHTML, /#334455/)
  b.patchMarkers([{ attachment: 'L1', text: '18°' }])
  assert.match(owner.innerHTML, /18°/)
  v.setScene(s.openApartment(key))
  assert.match(two.innerHTML, /18°/)
  assert.throws(
    () =>
      v.setScene(
        createScene({
          ...residence(),
          attachments: residence().attachments.map((a) => ({ ...a, object: 'other' })),
        }),
      ),
    /does not match/,
  )
  b.patchMarkers([{ attachment: 'L1', text: '13°' }])
  assert.match(two.innerHTML, /13°/)
  assert.equal(c.stats().subscribers, 3)
  for (const mounted of [a, b, v, w]) mounted.destroy()
  assert.equal(c.stats().subscribers, 0)
})
test('a same-named local marker is independent and an inherited alias targets its site ID', () => {
  const d = residence(),
    u = d.interiors[key]
  u.attachments.push({ id: 'L1', anchor: { element: 'l0-hall' }, object: 'local' })
  u.overlays.push({ type: 'badge', attachment: 'L1', text: 'A' })
  const s = createScene(d),
    c = createMarkerChannel(s),
    unit = s.openApartment(key)
  const alias = unit.document().attachments.find((a) => a.siteAttachmentId === 'L1').id
  const el = host(),
    v = createViewer(el, unit, { markerChannel: c, aggregate: 'individual' })
  v.patchMarkers([{ attachment: 'L1', text: 'new' }])
  assert.equal(c.stats().revision, 0)
  v.patchMarkers([{ attachment: alias, text: '28°' }])
  assert.equal(c.get('L1').text, '28°')
  assert.match(el.innerHTML, /new/)
  assert.match(el.innerHTML, /28°/)
  v.destroy()
})
test('replacement overlays hydrate latest values and duplicated presentations stay aligned', () => {
  const d = residence(),
    s = createScene(d),
    c = createMarkerChannel(s),
    el = host()
  const u = s.openApartment(key)
  const v = createViewer(el, u, { markerChannel: c, aggregate: 'individual', overlays: [] })
  c.patchMarkers([first])
  assert.doesNotMatch(el.innerHTML, /#334455/)
  v.updateOverlays([
    { type: 'label', attachment: 'L1' },
    { type: 'badge', attachment: 'L1' },
  ])
  assert.match(el.innerHTML, /#334455/)
  c.patchMarkers([{ attachment: 'L1', text: '20°' }])
  assert.equal((el.innerHTML.match(/aria-label="20°"/g) ?? []).length, 2)
  assert.doesNotMatch(u.render(), /#334455/)
  v.destroy()
})
