import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import ts from 'typescript'
import assert from 'node:assert/strict'
const pkg = JSON.parse(readFileSync('package.json'))
const baseline = JSON.parse(readFileSync('tests/fixtures/public-api.json'))
const modules = Object.entries(pkg.exports).filter(([, v]) => v.types)
const p = ts.createProgram(
  modules.map(([, v]) => v.types),
  { module: ts.ModuleKind.NodeNext, target: ts.ScriptTarget.ES2022, strict: true, noEmit: true },
)
const checker = p.getTypeChecker(),
  report = {}
for (const [key, entry] of modules) {
  const mod = await import('../' + entry.default)
  const names = Object.keys(mod).sort()
  const file = p.getSourceFile(entry.types)
  const values = checker
    .getExportsOfModule(checker.getSymbolAtLocation(file))
    .filter((x) => {
      const real = x.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(x) : x
      return real.flags & ts.SymbolFlags.Value
    })
    .map((x) => x.name)
    .sort()
  const missing = names.filter((x) => !values.includes(x)),
    extra = values.filter((x) => !names.includes(x))
  if (missing.length || extra.length) {
    console.error(key, { missing, extra })
    process.exitCode = 1
  }
  for (const name of baseline[key] ?? [])
    assert(names.includes(name), 'Removed ' + key + ' ' + name)
  report[key] = names
}
for (const key of Object.keys(baseline)) assert(report[key], key)
mkdirSync('dist/reports', { recursive: true })
writeFileSync('dist/reports/api.json', JSON.stringify(report, null, 2))
console.log(
  'Checked runtime names against declarations and the earlier export surface',
  Object.keys(report).length,
  'entry points',
)
