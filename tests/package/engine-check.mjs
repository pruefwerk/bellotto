// Qualification uses Node 24 to track actual ESM loads in a fresh consumer.
import { registerHooks } from 'node:module'
import assert from 'node:assert/strict'
const loads = new Set()
const hook = registerHooks({
  load(url, context, next) {
    if (url.includes('/node_modules/@pruefwerk/bellotto/')) loads.add(url.split('/').pop())
    return next(url, context)
  },
})
const { apartment, unitScene } = await import('@pruefwerk/bellotto/engine')
assert.match(
  unitScene(apartment('family')).render({ view: 'isometric', style: 'watercolor' }),
  /^<svg/,
)
hook.deregister()
assert(loads.has('engine.js'))
for (const file of [
  'index.js',
  'viewer.js',
  'materials.js',
  'symbols.js',
  'stylePacks.js',
  'gallery.js',
  'campus.js',
  'element.js',
  'worker.js',
  'cli.js',
])
  assert(!loads.has(file), file)
console.log('Engine isolation verified', loads.size, 'modules', Array.from(loads).sort().join(', '))
