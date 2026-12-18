import { residence } from './spatial.mjs'
import { block } from '../src/index.js'
export function courtyard() {
  const d = residence(),
    w = d.buildings[0].wings[0]
  d.name = 'Birch Court'
  w.facade = true
  w.mounts = [
    {
      id: 'array',
      kind: 'solar',
      x: 7,
      y: 8.9,
      width: 8,
      depth: 3.8,
      height: 0.12,
      clearance: 0.15,
    },
    { id: 'vent', kind: 'ventilation', x: 16.5, y: 9.5, width: 2.4, depth: 1.6, height: 0.72 },
  ]
  w.roofCuts = [
    {
      id: 'lightwell',
      depth: 0.45,
      polygon: [
        [4, 2],
        [8, 2],
        [8, 4],
        [4, 4],
      ],
    },
  ]
  const b = block('cedar', 'rectangle', {
    x: 38,
    y: 0,
    rotation: 12,
    roof: 'flat',
    name: 'Cedar House',
    floors: 2,
  })
  b.wings[0].facade = true
  b.wings[0].model.floors[0].rooms[0].apartment = 'vacant'
  d.buildings.push(b)
  d.passages = [{ from: 'birch/w0/floor/f0', to: 'cedar/w0/floor/f0' }]
  return d
}
