import { upgrade } from './geometry.js'
import { createSpatialIndex } from './spatial.js'
import { unitScene } from './unit.js'

// Normalize only the document family being opened. Site v2 and apartment
// v3 are siblings. Never reinterpret an apartment as a newer site format.
export function migrateDocument(input) {
  const doc = structuredClone(input)
  if (doc?.version === 3) return unitScene(doc).document()
  if (doc?.version !== 1 && doc?.version !== 2) throw Error('Unsupported document version')
  const d = doc.version === 1 ? upgrade(doc) : doc
  for (const [path, u] of Object.entries(d.interiors ?? {})) u.identity ??= path
  createSpatialIndex(d)
  return d
}
