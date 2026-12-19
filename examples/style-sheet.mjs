// A printable catalog made with the actual renderer. No screenshot assets.
import { createScene, styleInfo } from '../src/index.js'
import { indigo, orchard } from '../src/styles/stylePacks.js'
import { residence } from './spatial.mjs'
import { writeFileSync } from 'node:fs'

const model = residence()
model.features = [
  [6, 15],
  [7, 19],
  [13, 27],
  [34, 10],
  [34, 14],
  [32, 20],
  [23, 28],
  [6, 9],
  [24, 6],
  [12, 7],
].map(([x, y], i) => ({ id: 'tree' + i, kind: 'tree', x, y, width: 2, depth: 2 }))
model.features.push({ id: 'entry', kind: 'path', x: 19, y: 24, width: 2, depth: 8 })
const scene = createScene(model)
const sheet = [
  'technical',
  'blueprint',
  'ink',
  'graphite',
  'minimal',
  'clay',
  'watercolor',
  'storybook',
  'night',
  'industrial',
  'sandstone',
  'sketch',
  'wireframe',
  'siteframe',
  'fresco',
  indigo,
  orchard,
]
const width = 1784,
  height = 266 + 370 * Math.ceil(sheet.length / 4)
let svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="' +
  width +
  '" height="' +
  height +
  '" viewBox="0 0 ' +
  width +
  ' ' +
  height +
  '" role="img" aria-label="Birch House in ' +
  sheet.length +
  ' drawing styles" font-family="DejaVu Sans,sans-serif"><title>Bellotto by Prüfwerk · SVG styles</title><rect width="100%" height="100%" fill="#f3f2ea"/>'
svg +=
  '<g fill="#203d35"><text x="54" y="58" font-size="17" font-weight="700" letter-spacing="3">PRÜFWERK  /  BELLOTTO</text><text x="51" y="133" font-size="60" letter-spacing="-2" font-family="DejaVu Serif,serif">Birch House</text><text text-anchor="end" x="1730" y="132" font-size="22">SVG drawing styles   /   0.1.0 beta</text></g>'
for (const [i, style] of sheet.entries()) {
  const { name, paper, ink } = styleInfo(style)
  const label = name[0].toUpperCase() + name.slice(1)
  const p = scene.project({ style, view: 'site', overlays: [], prefix: 'swatch' + i })
  const x = 52 + (i % 4) * 424,
    y = 176 + Math.floor(i / 4) * 370
  svg +=
    '<g transform="translate(' +
    x +
    ' ' +
    y +
    ')"><rect width="408" height="354" rx="8" fill="' +
    paper +
    '" stroke="#bfc6bc"/>'
  svg += p.svg.replace(
    'width="' + p.w + '" height="' + p.h + '"',
    'x="8" y="9" width="392" height="286"',
  )
  svg +=
    '<g fill="' +
    ink +
    '"><text x="22" y="329" font-size="22" font-weight="600">' +
    label +
    '</text><text x="383" y="329" text-anchor="end" font-size="16">' +
    String(i + 1).padStart(2, '0') +
    '</text></g></g>'
}
svg +=
  '<g fill="#3c544b" font-size="19"><text x="52" y="' +
  (height - 46) +
  '">01–15   Built-in styles</text><text x="476" y="' +
  (height - 46) +
  '">16–17   Optional palettes</text><text text-anchor="end" x="1731" y="' +
  (height - 46) +
  '">Same site model and camera throughout</text></g></svg>'
writeFileSync(process.argv[2] ?? 'dist/style-sheet.svg', svg)
