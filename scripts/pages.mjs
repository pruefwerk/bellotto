import { execFileSync } from 'node:child_process'
import { copyFileSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, sep } from 'node:path'

const output = 'dist/pages'
const text = (file) => readFileSync(file, 'utf8')
const json = (file) => JSON.parse(text(file))
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char],
  )
const url = (file) => file.split('/').map(encodeURIComponent).join('/')
const link = (file, label, download = false) =>
  `<a href="${url(file)}"${download ? ' download' : ''}>${escape(label)}</a>`

const apps = [
  ['workbench.html', 'Studio', 'Edit buildings and sites, place annotations, and export SVG.'],
  ['studio.html', 'Apartment studio', 'Furnish rooms and inspect an apartment from several views.'],
  [
    'spatial-studio.html',
    'Spatial studio',
    'Explore a building, its interiors, and linked annotations.',
  ],
  ['roof-studio.html', 'Roof studio', 'Compare roof forms and inspect intersections.'],
  [
    'tour.html',
    'Architectural tours',
    'Walk through furnished rooms or explore the site and floor plans.',
  ],
  ['site.html', 'North Park', 'Explore a sample site with multiple buildings.'],
  ['styles.html', 'Atelier', 'Compare drawing styles on the same scene.'],
  ['gallery.html', 'Gallery', 'Try the Fresco cutaway, edit rooms, and export SVG.'],
  ['geometry-lab.html', 'Apartment geometry lab', 'Inspect and edit geometry in an apartment.'],
  [
    'site-geometry-lab.html',
    'Site geometry lab',
    'Inspect site geometry across rendering backends.',
  ],
  ['live.html', 'Live rendering lab', 'Watch an SVG drawing update as its model changes.'],
  [
    'live-devices.html',
    'Live devices',
    'Watch device states update across site and apartment views.',
  ],
]

const figures = [
  ['site-site.svg', 'Site overview'],
  ['unit-cutaway.svg', 'Maisonette cutaway'],
  ['junction.svg', 'Intersecting wings'],
]
const drawings = json('dist/reports/example-drawings.json').map((file) => 'examples/' + file)
const examples = globSync([
  'examples/*.{json,mjs}',
  'examples/frameworks/{index.html,main.js,package.json}',
  'examples/sveltekit/{package.json,vite.config.js}',
  'examples/sveltekit/src/**/*.{html,js,json,svelte}',
])
  .map((file) => file.split(sep).join('/'))
  .sort()
const models = examples.filter((file) => /^examples\/[\w-]+\.json$/.test(file))
const sources = examples.filter((file) => !models.includes(file))
const fileList = (files, download = false) =>
  `<ul class="pages-files">${files
    .map((file) => `<li>${link(file, file.replace(/^examples\//, ''), download)}</li>`)
    .join('')}</ul>`

const scaling = JSON.parse(
  execFileSync(process.execPath, ['benchmarks/scenes.mjs'], {
    encoding: 'utf8',
  }),
)
execFileSync(process.execPath, ['benchmarks/styles.mjs'], { stdio: 'inherit' })
const styles = json('dist/reports/style-performance.json')
const number = new Intl.NumberFormat('en', { maximumFractionDigits: 3 })
const format = (value) => (typeof value === 'number' ? number.format(value) : value)
function table(caption, columns, rows) {
  return `<div class="pages-table" tabindex="0" role="region" aria-label="${escape(caption)}">
  <table><caption>${escape(caption)}</caption>
  <thead><tr>${columns.map((label) => `<th scope="col">${escape(label)}</th>`).join('')}</tr></thead>
  <tbody>${rows
    .map(
      ([label, ...cells]) =>
        `<tr><th scope="row">${escape(label)}</th>${cells.map((cell) => `<td>${escape(format(cell))}</td>`).join('')}</tr>`,
    )
    .join('')}</tbody></table></div>`
}

const scalingTable = table(
  'Scene scaling',
  ['Detail', 'Buildings', 'Attachments', 'Compile median (ms)', 'SVG median (ms)', 'SVG bytes'],
  scaling.records.map((row) => [
    row.detail,
    row.buildings,
    row.attachments,
    row.compileMs,
    row.svgMs,
    row.bytes,
  ]),
)
const styleTables = [...new Set(styles.results.map((row) => row.view))]
  .map(
    (view) =>
      `<details><summary>${escape(view)}</summary>${table(
        `Style timings · ${view}`,
        [
          'Style',
          'Switch median (ms)',
          'Update median (ms)',
          'Update p95 (ms)',
          'Rebuilds',
          'SVG bytes',
        ],
        styles.results
          .filter((row) => row.view === view)
          .map((row) => [
            row.name,
            row.switchMs.median,
            row.retainedProjectionMs.median,
            row.retainedProjectionMs.p95,
            row.rebuilds,
            row.bytes,
          ]),
      )}</details>`,
  )
  .join('')

const sections = `
<section id="apps"><h2>Applications</h2>
<ul class="pages-apps">${apps
  .map(([file, title, description]) => `<li>${link(file, title)}<p>${escape(description)}</p></li>`)
  .join('')}</ul></section>
<section id="examples"><h2>Examples</h2>
<div class="pages-figures">${figures
  .map(
    ([file, title]) =>
      `<figure><a href="${url('examples/' + file)}"><img src="${url('examples/' + file)}" alt="${escape(title)}" loading="lazy"></a>
  <figcaption>${escape(title)}</figcaption></figure>`,
  )
  .join('')}</div>
<details><summary>SVG drawings</summary>${fileList([...drawings, 'style-sheet.svg'])}</details>
<details><summary>Scene models (JSON)</summary>${fileList(models, true)}</details>
<details><summary>CLI and framework source</summary>
<p>Download the source examples for Node.js, React, Vue, Web Components, and SvelteKit. The framework projects use the private Bellotto package and their own build tools.</p>
${fileList(sources, true)}</details></section>
<section id="benchmarks"><h2>Benchmarks</h2>
<p>Measured during this build with Node.js ${escape(process.version)} on ${escape(process.platform)} (${escape(process.arch)}). Times cover scene compilation and SVG generation or projection updates. Browser paint is outside these measurements.</p>
${scalingTable}
<h3>Style switches and retained updates</h3>
${styleTables}
<p>${link('benchmarks/scaling.json', 'Download scaling results', true)} · ${link('benchmarks/styles.json', 'Download style results', true)}</p>
</section>`

const replacements = {
  HEAD: '<link rel="stylesheet" href="pages.css">',
  HEADER: link('api/index.html', 'API reference'),
  NAV: '<a href="#apps">Applications</a><a href="#examples">Examples</a><a href="#benchmarks">Benchmarks</a>',
  CONTENT: sections,
}
const page = text('dist/index.html')
  .replace(/<!--PAGES_(HEAD|HEADER|NAV|CONTENT)-->/g, (_, key) => replacements[key])
  .replaceAll('href="#api"', 'href="api/index.html"')

rmSync(output, { recursive: true, force: true })
mkdirSync(output, { recursive: true })
function copy(source, destination = source) {
  const file = output + '/' + destination
  mkdirSync(dirname(file), { recursive: true })
  copyFileSync(source, file)
}

for (const [file] of apps) copy('dist/' + file, file)
for (const file of [...examples, ...drawings]) copy(file)
for (const file of ['LICENSE', 'style-sheet.svg']) copy('dist/' + file, file)
for (const file of ['api/index.html', 'api/schema.json']) copy('dist/' + file, file)
copy('docs/pages.css', 'pages.css')
copy('dist/reports/style-performance.json', 'benchmarks/styles.json')
writeFileSync(output + '/benchmarks/scaling.json', JSON.stringify(scaling, null, 2) + '\n')
writeFileSync(output + '/index.html', page)
console.log(
  `Built ${output} with ${apps.length} apps, ${examples.length + drawings.length + 1} examples, and both benchmark reports`,
)
