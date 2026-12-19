import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { verifyLicense, checkLicense, licenseId } from '../scripts/license.mjs'

const json = (p) => JSON.parse(read(p))
const pkg = json('package.json')
const lock = json('package-lock.json'),
  bytes = read('LICENSE')

test('custom license, package metadata and generated applications agree', () => {
  assert.equal(checkLicense().licenseId, licenseId)
  assert.equal(pkg.private, true)
  assert(read('README.md', 'utf8').includes(licenseId))
  for (const name of ['gallery', 'workbench', 'live-devices', 'styles', 'tour'])
    assert(read('dist/' + name + '.html', 'utf8').includes(licenseId), name)
})

test('inconsistent license metadata or header fails verification', () => {
  const verify = (p = pkg, l = lock, b = bytes) => verifyLicense(p, l, b)
  assert.throws(() => verify({ ...pkg, license: 'MIT' }))
  assert.throws(() => verify({ ...pkg, files: pkg.files.filter((f) => f !== 'LICENSE') }))
  assert.throws(() =>
    verify(pkg, { ...lock, packages: { '': { version: pkg.version, license: 'MIT' } } }),
  )
  assert.throws(() => verify(pkg, lock, bytes.subarray(1)))
})
