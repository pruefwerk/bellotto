import { writeFileSync } from 'node:fs'
import { block, createScene, site } from '@pruefwerk/bellotto'

const model = site([block('villa', 'rectangle', { roof: 'gabled', floors: 3 })])
model.attachments = [
  { id: 'pv', object: 'Inverter', anchor: { element: 'villa/w0/equipment/solar' } },
  { id: 'temp', object: 'Thermostat', anchor: { element: 'villa/w0/floor/f2/room/r2-0' } },
]
// Sample readings. Replace these values with the latest measurements in your app.
model.overlays = [
  { type: 'callout', attachment: 'pv', text: '3.2 kW', fill: '#123e17' },
  { type: 'callout', attachment: 'temp', text: '21.4 °C', fill: '#123e17' },
]
const scene = createScene(model)
writeFileSync('dist/fresco-scene.svg', scene.render({ view: 'cutaway', style: 'fresco' }))
