import { render, building, views } from '../src/index.js'
import { demo } from '../src/demo.js'
import { writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const hashes = {}
for (const view of ['legacy', ...views])
  for (const style of view === 'legacy' ? ['siteframe'] : ['siteframe', 'blueprint']) {
    const svg = view === 'legacy' ? render(building()) : render(demo(), { view, style })
    hashes[view + '/' + style] = createHash('sha256').update(svg).digest('hex')
  }
writeFileSync('tests/fixtures/drawings.json', JSON.stringify(hashes, null, 2))
