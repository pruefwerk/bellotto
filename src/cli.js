#!/usr/bin/env node
import { openSync, closeSync, readSync, writeFileSync } from 'node:fs'
import { inputLimits, parseInput, BellottoError } from './engine/input.js'
function readBounded(file) {
  const fd = file === '-' ? 0 : openSync(file, 'r'),
    limit = inputLimits.maxBytes
  try {
    const parts = []
    let total = 0
    while (total <= limit) {
      const part = Buffer.allocUnsafe(Math.min(65536, limit + 1 - total))
      const n = readSync(fd, part, 0, part.length, null)
      if (!n) return Buffer.concat(parts, total).toString('utf8')
      total += n
      parts.push(part.subarray(0, n))
    }
    throw new BellottoError('INPUT_LIMIT', 'Input exceeds maxBytes')
  } finally {
    if (file !== '-') closeSync(fd)
  }
}
import {
  migrateDocument,
  readDXF,
  writeDXF,
  createSpatialIndex,
  apartment,
  interchange,
  importPlan,
  createScene,
  render,
  upgrade,
  site,
  block,
  catalog,
  forms,
  styles,
  views,
  roofs,
} from './index.js'
import { demo } from './demo.js'
const [cmd, file, ...args] = process.argv.slice(2)
try {
  const opts = {}
  for (const arg of args) {
    const [, key, value] = /^--([a-z]+)=(.+)$/.exec(arg) ?? []
    if (
      ![
        'walls',
        'solid',
        'rotation',
        'style',
        'view',
        'floor',
        'wing',
        'visibility',
        'prefix',
        'out',
        'scale',
        'curve',
        'layer',
        'physical',
        'dimensions',
        'spread',
        'cut',
      ].includes(key)
    )
      throw Error('Unknown option ' + arg)
    if (['physical', 'solid', 'dimensions'].includes(key) && !['true', 'false'].includes(value))
      throw Error('Use true or false for ' + key)
    opts[key === 'curve' ? 'curveError' : key] = [
      'rotation',
      'curve',
      'scale',
      'cut',
      'spread',
    ].includes(key)
      ? Number(value)
      : ['solid', 'physical', 'dimensions'].includes(key)
        ? value === 'true'
        : value
  }
  let out
  if (cmd === 'catalog') out = { ...catalog, forms: Object.keys(forms), styles, views, roofs }
  else if (cmd === 'unit') out = apartment(file)
  else if (cmd === 'import') {
    const raw = readBounded(file)
    out = /\.dxf$/i.test(file)
      ? readDXF(raw, opts)
      : importPlan(raw.trim().startsWith('<') ? raw : parseInput(raw), opts.scale)
  } else if (cmd === 'dxf') out = writeDXF(parseInput(readBounded(file)), opts.floor)
  else if (cmd === 'objects')
    out = createSpatialIndex(parseInput(readBounded(file))).objects(opts.wing)
  else if (cmd === 'interchange') out = interchange(parseInput(readBounded(file)))
  else if (cmd === 'demo') out = demo()
  else if (cmd === 'new') out = site([block('main', file)])
  else if (['render', 'upgrade', 'validate', 'elements'].includes(cmd)) {
    const input = parseInput(readBounded(file))
    const scene = createScene(input)
    if (cmd === 'render') out = render(input, opts)
    if (cmd === 'upgrade') out = migrateDocument(input)
    if (cmd === 'elements') out = scene.elements()
    if (cmd === 'validate') {
      scene.project()
      out = { valid: true, elements: scene.elements().length }
    }
  } else
    throw Error(
      'Use demo, catalog, new FORM, or import|dxf|objects|validate|elements|upgrade|render FILE [--view=plan] [--out=PATH]',
    )
  const text = typeof out === 'string' ? out : JSON.stringify(out, null, 2)
  if (opts.out) writeFileSync(opts.out, text, { flag: 'wx' })
  else process.stdout.write(text + '\n')
} catch (e) {
  console.error(e.code ? e.code + ' ' + e.message : e.message)
  process.exitCode = 1
}
