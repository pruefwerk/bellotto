import { execFileSync, spawnSync } from 'node:child_process'
import { globSync, readFileSync, writeFileSync } from 'node:fs'

const check = process.argv.includes('--check')
const paths = '{apps,benchmarks,examples,scripts,src,tests}/**/*.{js,mjs,cjs,jsx}'
const result = spawnSync(
  'prettier',
  [check ? '--check' : '--write', '--ignore-path', '.gitignore', paths],
  { stdio: 'inherit' },
)
if (result.error) throw result.error
process.exitCode = result.status ?? 1

// Keep the app and guide templates intact around their inline scripts.
const script = /(<script(?:\s+type="module")?>)([\s\S]*?)(<\/script>)/g
for (const file of globSync(['apps/**/index.html', 'docs/*.html'])) {
  const original = readFileSync(file, 'utf8')
  const formatted = original.replace(script, (_, open, code, close) => {
    if (!code.trim()) return open + code + close
    const pretty = execFileSync('prettier', ['--stdin-filepath', file + '.js'], {
      input: code,
      encoding: 'utf8',
    })
    return open + '\n' + pretty + close
  })
  if (formatted === original) continue
  if (check) {
    console.error(`Inline JavaScript needs formatting in ${file}`)
    process.exitCode = 1
  } else {
    writeFileSync(file, formatted)
    console.log(`Formatted inline JavaScript in ${file}`)
  }
}
