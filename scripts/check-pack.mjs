import { checkLicense } from './license.mjs'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const pkg = JSON.parse(readFileSync('package.json'))
assert.equal(pkg.private, true)
checkLicense()
for (const key of [
  'dependencies',
  'optionalDependencies',
  'peerDependencies',
  'bundledDependencies',
])
  assert.equal(Object.keys(pkg[key] ?? {}).length, 0, key)
const dir = 'dist/pkg'
mkdirSync(dir, { recursive: true })
mkdirSync('dist/reports', { recursive: true })
const args = ['pack', '--json', '--ignore-scripts', '--pack-destination', dir]
const [result] = JSON.parse(
  process.env.npm_execpath
    ? execFileSync(process.execPath, [process.env.npm_execpath, ...args])
    : execFileSync('npm', args),
)
assert.equal(result.name, '@pruefwerk/bellotto')
assert.equal(result.version, pkg.version)
assert.equal(readdirSync(dir).filter((p) => p.endsWith('.tgz')).length, 1)
const expected = [
  'LICENSE',
  'package.json',
  'README.md',
  'schema.json',
  'docs/api.md',
  'docs/tours.md',
  ...['spatial', 'linked', 'solar-court', 'maisonette', 'courtyard'].map(
    (n) => 'examples/' + n + '.json',
  ),
]
for (const p of readdirSync('src', { recursive: true })) {
  const file = 'src/' + p.replaceAll('\\', '/')
  if (!statSync(file).isFile()) continue
  assert.match(file, /^src\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:js|d\.ts)$/)
  assert(!file.endsWith('/materials.js'))
  expected.push(file)
}
if (existsSync('NOTICE')) expected.push('NOTICE')
const files = result.files.map((f) => f.path)
assert.deepEqual(files.sort(), expected.sort())
for (const desc of Object.values(pkg.exports))
  for (const target of typeof desc === 'string' ? [desc] : Object.values(desc))
    assert(files.includes(target.slice(2)), target)
assert(files.includes('src/renderers/symbols.js'))
assert(result.unpackedSize < 4 * 1024 * 1024)
writeFileSync('dist/reports/pack.json', JSON.stringify(result, null, 2))
console.log(result.filename, files.length, 'files', result.size, 'compressed bytes')
