import { writeFileSync } from 'node:fs'
import { block, site, createScene } from '@pruefwerk/bellotto'
const scene = createScene(site([block('house', 'L', { floors: 3, roof: 'gabled' })]))
writeFileSync('dist/house.svg', scene.render({ view: 'site', style: 'storybook' }))
