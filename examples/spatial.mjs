import { block, site, apartment } from '../src/index.js'
export function residence() {
  const b = block('birch', 'rectangle', {
    floors: 3,
    roof: 'gabled',
    name: 'Birch House',
    x: 10,
    y: 12,
  })
  const w = b.wings[0],
    d = site([b], 'Birch House')
  w.width = 20
  w.depth = 12
  w.pitch = 28
  w.cores = [
    { kind: 'stair', id: 's1', x: 16.55, y: 2, width: 2.9, depth: 4, from: -1, to: 2 },
    { kind: 'lift', id: 'e1', x: 16.55, y: 7, width: 2.3, depth: 2.1, from: -1, to: 2 },
  ]
  w.basements = [2.6]
  d.interiors = {}
  d.placements = {}
  for (const [i, f] of w.model.floors.entries()) {
    f.name = ['Garden level', 'First floor', 'Second floor'][i]
    f.rooms = [{ id: 'slot' + i, kind: 'empty', apartment: 'a' }]
    const id = 'birch/w0/floor/' + f.id + '/apartment/a'
    const unit = apartment('family', { balcony: 'corner', rail: 'glass' })
    unit.name = 'Apartment ' + (i + 1)
    unit.levels[0].height = [3.1, 2.85, 2.85][i]
    d.interiors[id] = unit
    d.placements[id] = { x: 2.1, y: 0.04, rotation: 0 }
    for (const [j, key] of ['l0-s0', 'l0-s2', 'l0-n3'].entries()) {
      const tag = ['L', 'K', 'B'][j] + (i + 1)
      d.attachments.push({
        id: tag,
        object: ['Living room', 'Kitchen', 'Bathroom'][j] + ' · ' + (i + 1),
        anchor: { element: id + '/unit/' + key, mode: 'named', name: 'ceiling-center' },
      })
      d.overlays.push({
        type: 'badge',
        attachment: tag,
        text: tag,
        fill: ['#116359', '#235bab', '#80519c'][j],
      })
    }
  }
  return d
}
