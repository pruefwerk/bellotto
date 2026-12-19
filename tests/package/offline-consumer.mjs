import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  apartment,
  unitScene,
  createUnitMeshModel,
  block,
  site,
  createSiteMeshModel,
} from '@pruefwerk/bellotto'
import { compileTour, createTourViewer } from '@pruefwerk/bellotto/tour'
import { createRetainedRenderer } from '@pruefwerk/bellotto/retained'
const d = apartment('family', { balcony: 'corner', rail: 'glass' })
const m = createUnitMeshModel(d)
const old = m.mesh()
const edit = m.edit({ action: 'move', id: 'l0-s0-i0', x: 1.8 })
assert.equal(edit.rebuiltChunks, 1)
assert.equal(edit.retainedChunks, 113)
assert.equal(m.mesh().transparent, old.transparent)
assert.deepEqual(m.mesh().opaque, createUnitMeshModel(m.document()).mesh().opaque)
assert.equal(typeof createRetainedRenderer, 'function')
const svg = unitScene(m.document()).render({
  view: 'isometric',
  walls: 'low',
  furnished: true,
  rotation: 0,
  style: 'siteframe',
  selected: 'l0-s0-i0',
})
assert.equal(
  createHash('sha256').update(svg).digest('hex'),
  'bff5ad1868cc2f5d001aa4ba87a2ce8a36abb7e1b9f85f102685364114f5cd9e',
)
const s = createSiteMeshModel(site([block('west', 'L', { roof: 'gabled' })]))
const a = s.mesh()
s.updateRoom('west', 'w0', 'f0', 'r0-0', { name: 'Lounge' })
s.updateFloor('west', 'w0', 'f0', { name: 'Entrance' })
assert.equal(s.mesh(), a)
assert.equal(s.updateWing('west', 'w0', { roof: 'flat' }).retainedWings, 1)
const doc = JSON.parse(readFileSync('node_modules/@pruefwerk/bellotto/examples/linked.json'))
// Compiling a tour from the installed archive must work without the demo,
// a DOM, a WebGL context, or any of the checkout's source files.
const tour = compileTour(doc)
assert.equal(tour.kind, 'bellotto-tour')
assert.ok(tour.stops.some((stop) => stop.kind === 'room' && stop.available))
assert.ok(compileTour(unitScene(d)).modes.includes('visit'))
assert.equal(typeof createTourViewer, 'function')
assert.ok(!('compileTour' in (await import('@pruefwerk/bellotto'))))
console.log('Installed tour subpath passed')
const model = createSiteMeshModel(doc)
const id = Object.keys(doc.interiors)[0]
model.editApartment(id, { action: 'levelHeight', id: 'l0', height: 2.9 })
assert.equal(model.openApartment(id).document().levels[0].height, 2.9)
console.log(
  'Installed API, retained renderer, geometry, SVG, hierarchical edits and linked document passed',
)
const family = unitScene(d)
const key = { view: 'floor', labelPlacement: 'clear', selected: 'l0-s0-i0' }
const primed = family.project(key)
assert.equal(primed.roomLabels.length, 10)
assert.ok(primed.roomLabels.every((x) => x.box))
const iso = {
  view: 'isometric',
  walls: 'low',
  furnished: true,
  rotation: 0,
  style: 'siteframe',
  selected: key.selected,
}
family.render(iso)
const changed = family.edit({ action: 'move', id: key.selected, x: 1.8 })
assert.equal(changed.render(iso), svg)
assert.equal(changed.render(key), unitScene(changed.document()).render(key))
assert.equal(changed.workStats().plan.reusedRooms, 9)
assert.equal(changed.workStats().validation.scope, 'fixture')
assert.equal(changed.workStats().visibility.depthTests, 129)
assert.equal(edit.validation.fixturePairs, 4)
console.log('Installed linked floor, local validation and depth reuse passed')
import {
  junction,
  junctions,
  renderEnvelope,
  inspectSolid,
  unionWings,
  roofNetwork,
  createScene,
} from '@pruefwerk/bellotto'
for (const k of junctions) {
  const b = junction(k),
    fs = unionWings(b)
  assert.ok(inspectSolid(fs).closed)
  for (const view of ['isometric', 'plan', 'elevation']) {
    const render = renderEnvelope(b, { view, palette: 'tile', rotation: 23.5 })
    assert.deepEqual(render.runs, roofNetwork(fs))
    assert.ok(render.svg.includes('<svg'))
  }
  const portable = JSON.parse(JSON.stringify(site([b])))
  assert.ok(createScene(portable).render({ solid: true }).includes('<svg'))
}
const house = junction('cross')
assert.equal(renderEnvelope(house).runs.filter((e) => e.kind === 'valley').length, 4)
console.log('Installed roof studio exports, site round trips and shell reports passed')
import {
  createWorkspace,
  createSpatialIndex,
  createPortfolio,
  readDXF,
  writeDXF,
} from '@pruefwerk/bellotto'
import * as engine from '@pruefwerk/bellotto/engine'
import { createViewer as subViewer } from '@pruefwerk/bellotto/viewer'
import { createViewer as rootViewer } from '@pruefwerk/bellotto'
assert.equal(subViewer, rootViewer)
assert.equal(typeof engine.booleanSolid, 'function')
assert.equal(import.meta.resolve('@pruefwerk/bellotto/schema').endsWith('schema.json'), true)
import { registerArchitecture } from '@pruefwerk/bellotto/element'
assert.equal(typeof registerArchitecture, 'function')
assert.ok(import.meta.resolve('@pruefwerk/bellotto/worker').endsWith('worker.js'))
const buildingDoc = JSON.parse(
  readFileSync('node_modules/@pruefwerk/bellotto/examples/spatial.json'),
)
const workspace = createWorkspace(buildingDoc)
const all = workspace.query().objects()
assert.equal(all.length, 9)
assert.deepEqual(engine.createSpatialIndex(buildingDoc).objects(), all)
assert.deepEqual(createSpatialIndex(buildingDoc).objects(), all)
const apartmentKey = Object.keys(buildingDoc.interiors)[0]
const planFile = writeDXF(buildingDoc.interiors[apartmentKey])
assert.deepEqual(engine.readDXF(planFile), readDXF(planFile))
assert.equal(
  workspace.transact((d) => {
    d.interiors[apartmentKey].levels[0].height = 3.6
  }).applied,
  true,
)
const modified = workspace.document()
assert.ok(createPortfolio(modified).scene('birch').render({ view: 'exploded' }).startsWith('<svg'))
console.log('Installed engine, worker path, spatial inspection, editing, DXF and portfolio passed')

const sample12 = JSON.parse(
  readFileSync('node_modules/@pruefwerk/bellotto/examples/solar-court.json'),
)
const ground12 = 'birch/w0/floor/f0'
const slab12 = engine.createSpatialIndex(buildingDoc).slab(ground12)
assert.equal(slab12.openings.length, 2)
assert.deepEqual(slab12, createSpatialIndex(buildingDoc).slab(ground12))
const roof12 = engine.createSiteMeshModel(sample12).mesh({ building: 'court' })
assert.ok(roof12.chunks[0].mounts.some((m) => m.id === 'court/w0/mount/arrayA'))
assert.ok(createScene(sample12).render().includes('data-part="facade"'))
const frame12 = createScene(buildingDoc).project({ view: 'floor' }).floorFrame
assert.deepEqual(frame12.toFloor(frame12.toDrawing([0, 0])), [0, 0])
console.log('Installed floor apertures, mount meshes and facade SVG passed')
const court = JSON.parse(readFileSync('node_modules/@pruefwerk/bellotto/examples/courtyard.json'))
const draft = engine.migrateDocument(court)
const full = engine.createInteriorMeshModel(draft).mesh()
assert.ok(full.vertexCount > 0)
const from = 'birch/w0/floor/f0/apartment/a',
  to = 'cedar/w0/floor/f0/apartment/vacant'
const next = createWorkspace(draft)
const stable = next.query().handle(from + '/unit/l0-hall')
assert.ok(next.transfer(from, to).applied)
assert.equal(next.query().address(stable), to + '/unit/l0-hall')
console.log('Installed transfer and physical geometry passed')
assert.equal(engine.calibratePlan([0, 0], [200, 0], 5), 0.025)
assert.equal(typeof engine.tracePlan, 'function')
for (const view of [createScene(court), engine.createSiteMeshModel(court)]) {
  const unit = view.openApartment(from)
  const projection = unit.project({ view: 'floor' })
  assert.deepEqual(projection.clusters.flatMap((m) => m.ids).sort(), ['B1', 'K1', 'L1'])
  assert.equal(view.openApartment(from, { inherit: false }).document().attachments.length, 0)
  assert.equal(view.document().interiors[from].attachments.length, 0)
  for (const m of projection.clusters)
    assert.deepEqual(projection.hit(m.x, m.y), { attachments: m.ids })
}
console.log('Installed apartment device inheritance and picking passed')
import { createMarkerChannel } from '@pruefwerk/bellotto'
for (const make of [createMarkerChannel, engine.createMarkerChannel]) {
  const bus = make(court)
  let seen
  const stop = bus.subscribe(['L1'], (batch) => {
    seen = batch
  })
  bus.patchMarkers([
    { attachment: 'L1', text: '21.6 °C' },
    { attachment: 'L2', text: '23.5 °C' },
  ])
  assert.equal(seen.length, 1)
  assert.equal(seen[0].text, '21.6 °C')
  stop()
  assert.equal(bus.stats().subscribers, 0)
  bus.destroy()
}
console.log('Installed marker channels passed')
import { defineStyle } from '@pruefwerk/bellotto'
import { indigo, orchard } from '@pruefwerk/bellotto/styles'
for (const style of [
  'ink',
  'storybook',
  indigo,
  orchard,
  defineStyle({ name: 'linen', base: 'storybook', palette: { roof: '#314375' } }),
]) {
  const svg = unitScene(d).render({ view: 'floor', style })
  assert.match(svg, /<pattern /)
  assert.equal(engine.unitScene(d).render({ view: 'floor', style: structuredClone(style) }), svg)
  assert.match(createScene(court).render({ style }), /<pattern /)
}
console.log('Installed drawing styles and optional packs passed')
import { styles as catalog18, styleInfo as swatch18 } from '@pruefwerk/bellotto'
assert.equal(catalog18.length, 15)
assert(catalog18.includes('fresco'))
{
  const api = engine
  assert.deepEqual(api.styles, catalog18)
  for (const base of catalog18) {
    assert.deepEqual(api.styleInfo(base), swatch18(base))
    assert.equal(api.unitScene(d).render({ style: base }), unitScene(d).render({ style: base }))
  }
}
console.log('All 15 installed presets match on root and engine subpath')
