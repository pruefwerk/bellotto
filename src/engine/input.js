// Limits bound JSON ingestion. Geometry still needs a caller-owned time budget.
export const inputLimits = Object.freeze({
  maxBytes: 8388608,
  maxDepth: 64,
  maxNodes: 250000,
  maxArray: 50000,
  maxString: 65536,
})
export class BellottoError extends Error {
  constructor(code, message, options) {
    super(message, options)
    this.name = 'BellottoError'
    this.code = code
  }
}
function budget(limits = {}) {
  if (!limits || Array.isArray(limits) || typeof limits !== 'object')
    throw new BellottoError('INVALID_LIMIT', 'Expected import limits')
  for (const [key, n] of Object.entries(limits)) {
    if (
      !Object.hasOwn(inputLimits, key) ||
      !Number.isSafeInteger(n) ||
      n < 1 ||
      n > inputLimits[key]
    )
      throw new BellottoError('INVALID_LIMIT', 'Invalid import limit ' + key)
  }
  return { ...inputLimits, ...limits }
}
function requireSize(ok, label) {
  if (!ok) throw new BellottoError('INPUT_LIMIT', 'Input exceeds ' + label)
}
function inspectValue(root, b) {
  let nodes = 0
  const visit = (v, depth) => {
    requireSize(++nodes <= b.maxNodes, 'maxNodes')
    requireSize(depth <= b.maxDepth, 'maxDepth')
    if (typeof v === 'number' && !Number.isFinite(v))
      throw new BellottoError('INVALID_DOCUMENT', 'Expected finite numbers')
    if (typeof v === 'string') requireSize(v.length <= b.maxString, 'maxString')
    if (v && typeof v === 'object') {
      if (Array.isArray(v)) requireSize(v.length <= b.maxArray, 'maxArray')
      for (const key of Object.keys(v)) {
        requireSize(key.length <= b.maxString, 'maxString')
        visit(v[key], depth + 1)
      }
    }
  }
  visit(root, 1)
  return root
}
export function parseInput(text, limits) {
  const b = budget(limits)
  if (typeof text !== 'string') throw new BellottoError('INVALID_JSON', 'Expected JSON text')
  requireSize(
    text.length <= b.maxBytes && new TextEncoder().encode(text).length <= b.maxBytes,
    'maxBytes',
  )
  let value
  try {
    value = JSON.parse(text)
  } catch (cause) {
    throw new BellottoError('INVALID_JSON', 'Cannot parse JSON', { cause })
  }
  return inspectValue(value, b)
}
export function checkDocument(value) {
  if (!value || ![1, 2, 3].includes(value.version))
    throw new BellottoError('UNSUPPORTED_VERSION', 'Expected building v1, site v2 or apartment v3')
  return value
}
export function checkTransfer(value) {
  inspectValue(value, inputLimits)
  requireSize(
    new TextEncoder().encode(JSON.stringify(value)).length <= inputLimits.maxBytes,
    'maxBytes',
  )
  return checkDocument(value)
}
