import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseInput,
  parseDocument,
  createScene,
  BellottoError,
  inputLimits,
  building,
  site,
  block,
  apartment,
} from '@pruefwerk/bellotto'
import { spawnSync } from 'node:child_process'
test('bounded document readers preserve every generation and error category', () => {
  for (const d of [building(), site([block('west')]), apartment()]) {
    const loaded = parseDocument(JSON.stringify(d))
    assert.equal(loaded.version, d.version)
    assert.equal(createScene(loaded).render(), createScene(d).render())
  }
  for (const [s, code] of [
    ['{', 'INVALID_JSON'],
    ['{}', 'UNSUPPORTED_VERSION'],
    ['{"version":3}', 'INVALID_DOCUMENT'],
    ['1e999', 'INVALID_DOCUMENT'],
  ])
    assert.throws(
      () => parseDocument(s),
      (e) => e instanceof BellottoError && e.code === code,
    )
})
test('input limits count bytes, depth, keys, values and array entries', () => {
  for (const [text, lim] of [
    ['"é"', { maxBytes: 3 }],
    ['[[]]', { maxDepth: 1 }],
    ['{"abc":1}', { maxString: 2 }],
    ['[1,2]', { maxArray: 1 }],
    ['{"a":1}', { maxNodes: 1 }],
  ])
    assert.throws(() => parseInput(text, lim), { code: 'INPUT_LIMIT' })
  assert.equal(parseInput('"é"', { maxBytes: 4 }), 'é')
  for (const lim of [{ bad: 1 }, { maxBytes: 0 }, { maxDepth: 65 }, null])
    assert.throws(() => parseInput('0', lim), { code: 'INVALID_LIMIT' })
  assert(Object.isFrozen(inputLimits))
})
test('CLI validates streamed JSON and refuses oversize stdin before parsing', () => {
  const run = (input) =>
    spawnSync(process.execPath, ['src/cli.js', 'validate', '-'], { input, encoding: 'utf8' })
  assert.equal(run(JSON.stringify(apartment())).status, 0)
  const r = run(' '.repeat(inputLimits.maxBytes + 1))
  assert.equal(r.status, 1)
  assert.match(r.stderr, /INPUT_LIMIT/)
})
test('worker refuses oversized replacements, retains original, then resets', async () => {
  const responses = []
  globalThis.self = { postMessage: (r) => responses.push(r) }
  try {
    await import('@pruefwerk/bellotto/worker')
    const send = (data) => {
      self.onmessage({ data })
      return responses.at(-1)
    }
    const first = send({ id: 1, document: apartment() })
    assert(first.svg)
    assert.equal(
      send({ id: 2, document: { version: 3, foo: 'x'.repeat(65537) } }).code,
      'INPUT_LIMIT',
    )
    assert.equal(send({ id: 3 }).svg, first.svg)
    assert(send({ id: 4, reset: true }).reset)
    assert.equal(send({ id: 5 }).code, 'RENDER_FAILED')
  } finally {
    delete globalThis.self
  }
})
