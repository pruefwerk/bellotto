import { render, block, site, createScene } from '../src/index.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { building, catalog, normalize } from '../src/engine/model.js'
import { project, roomDepth } from '../src/renderers/frescoProjection.js'
import { roomLayout } from '../src/renderers/frescoRooms.js'

test('Fresco furniture uses the parquet corners and vertical wall heights', () => {
  assert.deepEqual(project(0, -roomDepth), [-192, -105.6])
  assert.deepEqual(project(184, 0, 100), [184, -153.36])
  assert.deepEqual(project(184, roomDepth, 0), [376, 52.24])
})

function checkLayout(room, width) {
  const { pieces, fitted, scale } = roomLayout(room, width)
  assert.deepEqual(pieces.map((p) => p.kind).sort(), [...room.items].sort())
  for (const [i, p] of pieces.entries()) {
    const message = room.kind + ' at width ' + width + ' with ' + room.items.join(', ')
    assert(
      p.w > 0 && p.d > 0 && p.x > 0 && p.x + p.w < width && p.y > 0 && p.y + p.d < roomDepth,
      message,
    )
    if (fitted) assert(p.y > 26 * scale, message)
    for (const q of pieces.slice(i + 1)) {
      // From this camera, a preceding footprint must be behind or to
      // the right of the next one. This also excludes intersecting pairs.
      assert(p.y + p.d < q.y || q.x + q.w < p.x, message)
    }
  }
}

test('Fresco presets leave space between furniture, walls and fitted cabinets', () => {
  const b = building('residential', 1)
  for (const kind of catalog.rooms) {
    b.floors[0].rooms = [{ id: 'room', kind }]
    const room = normalize(b).floors[0].rooms[0]
    for (let n = 1; n <= 12; n++) checkLayout(room, 552 / n)
  }
})

test('Fresco edits keep repeated and mixed furniture in separate floor areas', () => {
  for (const width of [46, 138, 184, 552]) {
    for (const [i, item] of catalog.furniture.entries()) {
      for (let count = 1; count <= 6; count++) {
        checkLayout({ kind: 'living', custom: true, items: Array(count).fill(item) }, width)
        const mixed = Array.from(
          { length: count },
          (_, j) => catalog.furniture[(i + j) % catalog.furniture.length],
        )
        checkLayout({ kind: 'dining', custom: true, items: mixed }, width)
      }
    }
  }
})

test('Fresco stairs meet the doorway and a centered path at grade', () => {
  const svg = render(building(), { view: 'cutaway', style: 'fresco' })
  const steps = svg.match(/<g data-part="entrance-steps">([\s\S]*?)<\/g>/)[1]
  const tops = [...steps.matchAll(/<path fill="url\(#arch-limestone\)"[^>]* d="([^"]+)"/g)].map(
    (m) => m[1],
  )
  assert.equal(tops.length, 5)
  for (const [i, top] of tops.entries()) {
    const z = 5 * (i + 1),
      run = 60 - 10 * i
    const corners = [
      [226, 0],
      [326, 0],
      [326, run],
      [226, run],
    ].map(([x, y]) => project(x, y, z))
    assert.equal(top, 'M' + corners.join('L') + 'Z')
  }
  assert(steps.includes('L' + project(326, 60, 0) + 'L' + project(226, 60, 0)))
  assert(
    svg.includes(
      'translate(' +
        project(226, 60, 0).join(' ') +
        ') scale(1)"><g transform="matrix(1 -0.29 0.8 0.44 0 0)"><rect fill="#e3bf9a" x="0" y="0" width="100"',
    ),
  )
  assert.doesNotMatch(
    render(building(), { view: 'cutaway', style: 'fresco', floor: 'f0' }),
    /entrance-steps/,
  )
})

test('Fresco cutaways work through the scene API with picked rooms and live overlays', () => {
  const doc = site([
    block('villa', 'rectangle', { roof: 'gabled' }),
    block('other', 'rectangle', { x: 40 }),
  ])
  const room = 'villa/w0/floor/f2/room/r2-0'
  doc.attachments = [
    { id: 'meter', object: 'Meter', anchor: { element: 'villa/w0/equipment/solar' } },
    { id: 'sensor', object: 'Sensor', anchor: { element: room } },
  ]
  const scene = createScene(doc)
  const options = { style: 'fresco', view: 'cutaway', prefix: 'villa' }
  const p = scene.project(options)
  assert.match(p.svg, /data-part="entrance-steps"/)
  assert.match(p.svg, /data-roof="gabled"/)
  assert.match(p.svg, /url\(#villa-tiles\)/)
  assert.match(p.svg, /data-element="villa\/w0\/floor\/f2\/room\/r2-0"/)
  assert.equal(p.point({ element: 'other/w0/roof' }), null)
  assert.equal(p.point({ element: 'villa/w0/floor/f1/room/r1-0' }), null)
  for (let i = 0; i < 3; i++) {
    const element = 'villa/w0/floor/f2/room/r2-' + i
    const point = p.point({ element, mode: 'named', name: 'floor-center' })
    assert.equal(p.hit(...point).element, element)
  }
  const overlays = doc.attachments.map(({ id }) => ({
    type: 'callout',
    attachment: id,
    text: 'Reading',
  }))
  const live = scene.project({ ...options, overlays })
  assert.equal(live.layers.base, p.layers.base)
  assert.equal(live.clusters.length, 2)
  for (const a of doc.attachments) {
    const { x, y, box } = live.clusters.find((c) => c.ids.includes(a.id))
    assert.deepEqual([x, y], live.point(a.anchor))
    assert.deepEqual(live.hit((box[0] + box[2]) / 2, (box[1] + box[3]) / 2).attachments, [a.id])
  }
  const lower = scene.project({
    ...options,
    floor: 'f1',
    overlays,
    transparent: true,
    furnished: false,
  })
  assert.equal(lower.clusters.length, 1)
  assert.doesNotMatch(lower.svg, /url\(#villa-tooth\)|data-item=/)
  assert.match(scene.render({ ...options, wing: 'other/w0' }), /data-roof="pitched"/)
  assert.doesNotMatch(scene.render({ ...options, physical: true }), /data-part="entrance-steps"/)
  assert.throws(() => scene.project({ ...options, floor: 'missing' }), /Unknown floor/)
})

test('Fresco section room picking uses the same floor positions as the rendered cells', () => {
  const scene = createScene(site([block('villa', 'rectangle', { roof: 'pitched', floors: 3 })]))
  const options = { style: 'fresco', view: 'section', prefix: 'villa' }
  const p = scene.project(options)
  assert.match(p.svg, /url\(#villa-tiles\)/)
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const element = 'villa/w0/floor/f' + i + '/room/r' + i + '-' + j
      const cell = p.svg.split('data-element="' + element + '"')[1]
      const [, x, y] = cell.match(/translate\(([\d.]+) ([\d.]+)\)/).map(Number)
      assert.equal(p.hit(x + 105, y + 38).element, element)
      assert.deepEqual(p.point({ element }), [x + 105.5, y + 38.5])
    }
  }
  assert.doesNotMatch(scene.render({ ...options, physical: true }), /url\(#villa-soil\)/)
})
