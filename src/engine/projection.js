// Independent mounted cameras cannot displace each other's structural
// projection. Ordinary scene.project calls still use just one retained slot.
export const projectionSlot = Symbol('mounted projection')
export function projectionCache(key, prepare) {
  const cameras = new WeakMap(),
    standalone = {}
  let builds = 0,
    reuses = 0
  return {
    project(options) {
      const owner = options[projectionSlot] ?? standalone
      let record = cameras.get(owner)
      const next = JSON.stringify(key(options))
      if (!record || next !== record.key) {
        record = { key: next, compiled: prepare(options) }
        cameras.set(owner, record)
        builds++
      } else reuses++
      return record.compiled(options)
    },
    stats: () => ({ builds, reuses }),
  }
}
// Only renderer-generated partitions are trusted. Serialized SVG and the
// public layer structure are independent of these DOM optimization hints.
const partitions = new WeakMap()
export function baseFragments(layer) {
  return partitions.get(layer)
}
export function layers(head, base, marks, parts) {
  const layer = {
    head,
    base,
    items: marks.items,
    get overlay() {
      return marks.svg
    },
  }
  // Export stays byte-compatible with the previous complete SVG renderer.
  if (parts) partitions.set(layer, parts)
  return Object.freeze(layer)
}
export function withLayers(result, layer) {
  return {
    ...result,
    layers: layer,
    get svg() {
      return layer.head + layer.base + layer.overlay + '</svg>'
    },
  }
}
