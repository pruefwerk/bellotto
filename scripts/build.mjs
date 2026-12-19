import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { basename } from 'node:path'
import ts from 'typescript'
import { building, render, catalog } from '../src/index.js'
const drawings = []
function writeDrawing(file, svg) {
  writeFileSync('examples/' + file, svg)
  drawings.push(file)
}

for (const [i, type] of catalog.types.entries()) {
  const b = building(type, type === 'industrial' ? 1 : 3)
  writeFileSync('examples/' + type + '.json', JSON.stringify(b, null, 2))
  for (const view of catalog.views) writeDrawing(type + '-' + view + '.svg', render(b, { view }))
}
writeDrawing(
  'fresco.svg',
  render({ ...building(), roof: 'gabled' }, { style: 'fresco', view: 'cutaway' }),
)
writeDrawing('fresco-section.svg', render(building(), { style: 'fresco', view: 'section' }))
const suite = catalog.styles.map((style, i) => render(building(catalog.types[i]), { style }))
suite.forEach((s, i) => writeDrawing(catalog.styles[i] + '.svg', s))
import { demo } from '../src/demo.js'
import { block, forms, site, views, styles } from '../src/engine/geometry.js'
mkdirSync('dist/reports', { recursive: true })
const paths = Object.fromEntries(
  readdirSync('src', { recursive: true })
    .filter((p) => p.endsWith('.js'))
    .map((p) => [basename(p, '.js'), 'src/' + p]),
)
function bundleModule(name, extraExports = [], file = paths[name]) {
  const source = readFileSync(file, 'utf8')
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)
  const exports = [...extraExports]
  const parts = []
  let cursor = 0
  for (const statement of ast.statements) {
    const start = statement.getStart(ast)
    if (ts.isImportDeclaration(statement)) {
      const bindings = statement.importClause?.namedBindings
      if (statement.importClause?.name || !bindings || !ts.isNamedImports(bindings))
        throw new Error(`Expected named imports in ${file}`)
      const names = bindings.elements.map(({ propertyName, name }) =>
        propertyName ? `${propertyName.text}: ${name.text}` : name.text,
      )
      parts.push(
        source.slice(cursor, start),
        `const { ${names.join(', ')} } = modules.${basename(statement.moduleSpecifier.text, '.js')};`,
      )
      cursor = statement.end
    } else if (ts.isExportDeclaration(statement)) {
      if (!statement.exportClause || !ts.isNamedExports(statement.exportClause))
        throw new Error(`Expected named exports in ${file}`)
      const moduleName =
        statement.moduleSpecifier && basename(statement.moduleSpecifier.text, '.js')
      for (const { propertyName, name } of statement.exportClause.elements) {
        const binding = (propertyName ?? name).text
        exports.push(
          moduleName
            ? `${name.text}: modules.${moduleName}.${binding}`
            : `${name.text}: ${binding}`,
        )
      }
      parts.push(source.slice(cursor, start))
      cursor = statement.end
    } else {
      const modifier = statement.modifiers?.find(
        (token) => token.kind === ts.SyntaxKind.ExportKeyword,
      )
      if (!modifier) continue
      const names = ts.isVariableStatement(statement)
        ? statement.declarationList.declarations.map((declaration) => declaration.name)
        : [statement.name]
      for (const identifier of names) {
        if (!identifier || !ts.isIdentifier(identifier))
          throw new Error(`Expected an exported identifier in ${file}`)
        exports.push(identifier.text)
      }
      parts.push(source.slice(cursor, modifier.getStart(ast)))
      cursor = modifier.end
    }
  }
  parts.push(source.slice(cursor))
  return `modules.${name}=(()=>{\n${parts.join('')}\nreturn {${exports.join(',')}}})();`
}

const modules = {}
for (const name of [
  'model',
  'input',
  'symbols',
  'iso',
  'section',
  'tint',
  'finishes',
  'drawing',
  'frescoGarden',
  'frescoProjection',
  'frescoFurniture',
  'frescoRooms',
  'fresco',
  'frescoSection',
  'illustration',
  'polygon',
  'regions',
  'slabs',
  'identity',
  'layout',
  'facade',
  'equipment',
  'boundary',
  'solid',
  'visibility14',
  'solids14',
  'geometry',
  'envelope',
  'visibility',
  'campus',
  'detail',
  'overlays',
  'projection',
  'gpu',
  'retained',
  'markerChannel',
  'viewer',
  'apartment',
  'planImport',
  'interior',
  'author',
  'scan',
  'furniture',
  'walls',
  'painter',
  'surfaces',
  'unitParts',
  'planLabels',
  'unit',
  'exchange',
  'circulation',
  'spatialView',
  'anchors',
  'navigation',
  'spatial',
  'migrate',
  'portfolio',
  'mesh',
  'meshRenderer',
  'siteStructure',
  'siteMesh',
  'siteRaster',
  'geometryPreview',
  'sitePreview',
  'index',
  'demo',
]) {
  modules[name] = bundleModule(name)
}
const namedOptions = styles
  .map(
    (name) => '<option value="' + name + '">' + name[0].toUpperCase() + name.slice(1) + '</option>',
  )
  .join('')
const notice =
  '/*! Bellotto | Copyright (c) 2026 Sebastian Kaiser | LicenseRef-Bellotto-IBSA-1.1 | See LICENSE */\n'
const script =
  notice +
  'const modules={};\n' +
  Object.values(modules).join('\n') +
  '\nconst lib={...modules.index,...modules.demo};'
// The Gallery uses the package drawing kit with its own section composition.
const gallery = [
  'model',
  'symbols',
  'iso',
  'section',
  'tint',
  'finishes',
  'drawing',
  'frescoGarden',
  'frescoProjection',
  'frescoFurniture',
  'frescoRooms',
  'fresco',
  'frescoSection',
  'illustration',
]
const galleryLib =
  notice +
  'const modules={};\n' +
  gallery
    .map((key) => (key === 'model' ? bundleModule(key, ['defaults']) : modules[key]))
    .join('\n') +
  '\n' +
  bundleModule('gallerySection', [], 'apps/gallery/section.js') +
  '\nconst {defaults,building,catalog}=modules.model;\n' +
  'const render=(doc,options)=>modules.illustration.illustrate(doc,options,modules.gallerySection.gallerySection);'
writeFileSync(
  'dist/gallery.html',
  readFileSync('apps/gallery/index.html', 'utf8')
    .replace('/*LIB*/', () => galleryLib)
    .replace(/\/\*STYLES\*\/\s*\[\]/, JSON.stringify(styles)),
)
writeFileSync(
  'dist/roof-studio.html',
  readFileSync('apps/roof/index.html', 'utf8').replace('/*LIB*/', () => script),
)
writeFileSync(
  'dist/site.html',
  readFileSync('apps/site/index.html', 'utf8').replace('/*LIB*/', () => script),
)
writeFileSync(
  'dist/site-geometry-lab.html',
  readFileSync('apps/site-geometry/index.html', 'utf8').replace('/*LIB*/', () => script),
)
writeFileSync(
  'dist/geometry-lab.html',
  readFileSync('apps/geometry/index.html', 'utf8').replace('/*LIB*/', () => script),
)
writeFileSync(
  'dist/live.html',
  readFileSync('apps/live/index.html', 'utf8').replace('/*LIB*/', () => script),
)
const d = demo()
writeFileSync('examples/site.json', JSON.stringify(d, null, 2))
for (const view of views) writeDrawing('site-' + view + '.svg', render(d, { view }))
for (const form of Object.keys(forms))
  writeDrawing('form-' + form + '.svg', render(site([block('main', form)])))
import './schema.mjs'
import { apartment, unitScene } from '../src/index.js'
writeFileSync(
  'dist/studio.html',
  readFileSync('apps/apartment/index.html', 'utf8').replace('/*LIB*/', () => script),
)
const unit = apartment('maisonette', { balcony: 'corner', rail: 'metal' })
writeFileSync('examples/maisonette.json', JSON.stringify(unit, null, 2))
for (const view of ['isometric', 'cutaway', 'floor', 'section', 'exploded'])
  writeDrawing('unit-' + view + '.svg', unitScene(unit).render({ view }))
const lab = block('arc', 'rectangle', { rotation: 24, roof: 'gabled', floors: 3 })
lab.wings[0].footprint = [
  [0, 0],
  [24, 0],
  [24, 6],
  [12, 6],
  [12, 14],
  [0, 14],
]
lab.wings.push({
  ...block('annex', 'rectangle', { roof: 'gabled', floors: 3 }).wings[0],
  id: 'annex',
  x: 5,
  y: 7,
})
const joint = site([lab], 'Intersecting wings')
writeFileSync('examples/junction.json', JSON.stringify(joint, null, 2))
writeDrawing('junction.svg', render(joint, { solid: true }))
const linked = block('home'),
  floor = linked.wings[0].model.floors[0]
floor.rooms[0].apartment = 'a'
writeFileSync(
  'examples/linked.json',
  JSON.stringify(
    { ...site([linked]), interiors: { ['home/w0/floor/' + floor.id + '/apartment/a']: unit } },
    null,
    2,
  ),
)
const family = unitScene(apartment())
for (const [name, opts] of Object.entries({
  default: {},
  reverse: { rotation: 210 },
  low: { walls: 'low' },
  cut: { view: 'cutaway', rotation: 80 },
  plan: { view: 'floor' },
  angled: { rotation: 135 },
})) {
  writeDrawing('check-' + name + '.svg', family.render({ view: 'isometric', ...opts }))
}
import { residence } from '../examples/spatial.mjs'
const spatialFixture = residence()
writeFileSync('examples/spatial.json', JSON.stringify(spatialFixture, null, 2))
writeFileSync(
  'dist/spatial-studio.html',
  readFileSync('apps/spatial/index.html', 'utf8').replace(
    '/*LIB*/',
    () => script + '\nconst example=' + JSON.stringify(spatialFixture),
  ),
)
import { courtyard } from '../examples/courtyard.mjs'
const court = courtyard()
writeFileSync('examples/courtyard.json', JSON.stringify(court, null, 2))
writeFileSync(
  'dist/workbench.html',
  readFileSync('apps/studio/index.html', 'utf8')
    .replace('<!--NAMED_STYLES-->', namedOptions)
    .replace('/*LIB*/', () => script + '\nconst initial=' + JSON.stringify(court)),
)
writeFileSync(
  'dist/live-devices.html',
  readFileSync('apps/live-devices/index.html', 'utf8')
    .replace('<!--NAMED_STYLES-->', namedOptions)
    .replace('/*LIB*/', () => script + '\nconst initial=' + JSON.stringify(spatialFixture)),
)
// Bundle optional palettes only in the comparison page.
const display = residence()
display.features = [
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
display.features.push({ id: 'entry', kind: 'path', x: 19, y: 24, width: 2, depth: 8 })
display.attachments = [
  { id: 'ticket42', object: 'Work order 42', anchor: display.attachments[0].anchor },
]
display.overlays = []
const palettes = bundleModule('stylePacks')
writeFileSync(
  'dist/styles.html',
  readFileSync('apps/atelier/index.html', 'utf8').replace(
    '/*LIB*/',
    () =>
      script +
      '\nconst initial=' +
      JSON.stringify(display) +
      ';\n' +
      palettes +
      '\nconst packs=modules.stylePacks;',
  ),
)

await import('../examples/style-sheet.mjs')
writeFileSync('dist/reports/example-drawings.json', JSON.stringify(drawings.sort()))

// Keep the perspective renderer out of all SVG applications.
const tourScript =
  script +
  '\n' +
  [
    'profiles',
    'tourCamera',
    'tourStops',
    'tourPaths',
    'tourJourney',
    'tourPlan',
    'tourFittings',
    'tourShell',
    'tourGarden',
    'tourLight',
    'tourBatch',
    'tourCache',
    'tourMarkers',
    'tourGL',
    'tourPanel',
    'tourTargets',
    'tourControls',
    'tourSurface',
    'tourViewer',
  ]
    .map((name) => bundleModule(name))
    .join('\n') +
  '\n' +
  bundleModule('spatialExample', [], 'examples/spatial.mjs') +
  '\n' +
  bundleModule('showcase', [], 'examples/tourHouse.mjs')
writeFileSync(
  'dist/tour.html',
  readFileSync('apps/tour/index.html', 'utf8').replace('/*LIB*/', () => tourScript),
)
