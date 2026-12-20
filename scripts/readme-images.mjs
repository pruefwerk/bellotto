import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { apartment, block, building, createScene, render, site } from '@pruefwerk/bellotto'

const root = new URL('../', import.meta.url)
const out = new URL('docs/images/', root)
mkdirSync(out, { recursive: true })
mkdirSync(new URL('dist/', root), { recursive: true })
const save = (name, svg) => writeFileSync(new URL(name + '.svg', out), svg)

execFileSync(process.execPath, ['examples/fresco.mjs'], { cwd: fileURLToPath(root) })
save('fresco-scene', readFileSync(new URL('dist/fresco-scene.svg', root)))
save('section', render(building(), { style: 'fresco', view: 'section' }))

const rooms = createScene(apartment('family'))
save('family-plan', rooms.render({ view: 'floor', style: 'ink' }))
save('family-rooms', rooms.render({ view: 'isometric', style: 'storybook' }))

const house = block('house', 'L', { floors: 3, roof: 'gabled' })
const courtyard = createScene(site([house], 'Courtyard House'))
save('courtyard', courtyard.render({ view: 'site', style: 'storybook' }))
