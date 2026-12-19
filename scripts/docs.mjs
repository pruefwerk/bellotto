import { copyFileSync, mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import ts from 'typescript'
import { createScene, styleInfo } from '../src/index.js'
import { residence } from '../examples/spatial.mjs'
const text = (p) => read(p, 'utf8')
const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const mod = Object.entries(JSON.parse(text('package.json')).exports).filter(([, v]) => v.types)
const p = ts.createProgram(
  mod.map(([, v]) => v.types),
  { module: ts.ModuleKind.NodeNext, target: ts.ScriptTarget.ES2022, strict: true },
)
const checker = p.getTypeChecker(),
  items = []
for (const [key, entry] of mod) {
  const file = p.getSourceFile(entry.types)
  for (const x of checker.getExportsOfModule(checker.getSymbolAtLocation(file))) {
    const real = x.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(x) : x
    const declarations = real.declarations.map((d) => d.getText()).join('\n')
    items.push(
      '<details><summary>' +
        esc(x.name) +
        ' <small>@pruefwerk/bellotto' +
        key.slice(1) +
        '</small></summary><pre>' +
        esc(declarations) +
        '</pre></details>',
    )
  }
}
const data = residence()
data.features = [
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
data.features.push({ id: 'entry', kind: 'path', x: 19, y: 24, width: 2, depth: 8 })
const scene = createScene(data)
let art = '',
  modes = '',
  guide = '',
  nav = ''
for (const [i, style] of ['watercolor', 'technical', 'ink', 'night'].entries()) {
  const svg = scene.render({ view: 'site', style, overlays: [], prefix: 'example' + i })
  art +=
    '<div id="view' +
    i +
    '"' +
    (i ? ' hidden' : '') +
    '><div class="plate" style="background:' +
    styleInfo(style).paper +
    '">' +
    svg +
    '</div></div>'
  modes +=
    '<button data-plate="view' +
    i +
    '" aria-pressed="' +
    (i === 0) +
    '">' +
    style[0].toUpperCase() +
    style.slice(1) +
    '</button>'
}
for (const [index, s] of text('docs/api.md').split(/^## /m).slice(1).entries()) {
  const [title, ...lines] = s.split('\n'),
    id = 'topic' + index
  const headingId = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  nav += '<a href="#' + id + '">' + esc(title) + '</a>'
  const body = lines
    .join('\n')
    .trim()
    .split('```')
    .map((part, k) =>
      k % 2
        ? '<pre>' + esc(part.replace(/^js\s*/, '')) + '</pre>'
        : part
            .split('\n\n')
            .map((line) => (line.trim() ? '<p>' + esc(line) + '</p>' : ''))
            .join(''),
    )
    .join('')
  guide +=
    '<section id="' +
    id +
    '"><div class="kicker">' +
    String(index + 2).padStart(2, '0') +
    ' &nbsp; / &nbsp; Guide</div><h2 id="' +
    headingId +
    '">' +
    esc(title) +
    '</h2>' +
    body +
    '</section>'
}
const license = text('LICENSE')
write('dist/LICENSE', license)
const style = text('docs/guide.css')
const entries = items.sort().join('')
function renderTemplate(file, parts) {
  return text(file).replace(/<!--(\w+)-->/g, (marker, name) => parts[name] ?? marker)
}

function reference(heading, resources = '') {
  return renderTemplate('docs/api-reference.html', {
    API_HEADING: heading,
    API_RESOURCES: resources,
    API: entries,
  })
}

// Inline GitHub's mark so the guide and API reference also work offline.
// https://github.githubassets.com/favicons/favicon.svg
const repository = `<a class="repository" href="https://github.com/pruefwerk/bellotto" aria-label="Bellotto on GitHub" title="Bellotto on GitHub">${text('docs/github.svg')}</a>`
const parts = {
  REPOSITORY: repository,
  STYLE: style,
  LICENSE: esc(license),
  ART: art,
  MODES: modes,
  NAV: nav,
  GUIDE: guide,
  REFERENCE: reference('<h2>API reference</h2>'),
  SAMPLE: esc(text('README.md').split('```js\n')[1].split('```')[0].trim()),
}
write('dist/index.html', renderTemplate('docs/index.html', parts))
mkdirSync('dist/api', { recursive: true })
write(
  'dist/api/index.html',
  renderTemplate('docs/api.html', {
    REPOSITORY: repository,
    STYLE: style,
    REFERENCE: reference(
      '<h1>API reference</h1>',
      '<p><a href="schema.json">Scene JSON Schema</a> · <a href="../index.html#input-and-errors">Worker messages and input limits</a></p>',
    ),
  }),
)
copyFileSync('schema.json', 'dist/api/schema.json')
console.log('Generated', items.length, 'reference entries')
