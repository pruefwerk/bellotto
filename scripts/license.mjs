import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

export const licenseId = 'LicenseRef-Bellotto-IBSA-1.1'
export const npmLicense = 'SEE LICENSE IN LICENSE'
export const licensor = 'Sebastian Kaiser'
export const licenseTitle = 'Bellotto Internal Business Source Available License 1.1'

export function verifyLicense(pkg, lock, bytes) {
  const body = bytes.toString('utf8')
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  assert.equal(pkg.license, npmLicense, 'npm must point to the custom license')
  assert.equal(pkg.author, licensor)
  assert(pkg.files.includes('LICENSE'))
  assert.equal(lock.version, pkg.version)
  assert.equal(lock.packages[''].version, pkg.version)
  assert.equal(lock.packages[''].license, npmLicense)
  assert(
    body.startsWith(
      licenseTitle +
        '\nSPDX-License-Identifier: ' +
        licenseId +
        '\n\nCopyright (c) 2026 ' +
        licensor +
        '\n',
    ),
  )
  assert.deepEqual(
    [...body.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1])),
    Array.from({ length: 23 }, (_, i) => i + 1),
  )
  return { licenseId, sha256 }
}

export function checkLicense() {
  const read = (path) => JSON.parse(readFileSync(path))
  return verifyLicense(read('package.json'), read('package-lock.json'), readFileSync('LICENSE'))
}
