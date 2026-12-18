// Shared geometry primitives. Coordinates are level-local metres, independent of
// camera, renderer and application semantics. SVG keeps its historical face order.
import { rect2, spin, edges } from '../engine/polygon.js'
import { parts } from './furniture.js'

export const roomColors = Object.freeze({
  bathroom: '#dfedf3',
  kitchen: '#e4ebee',
  wc: '#d4e5eb',
  shower: '#d9e8f4',
  corridor: '#f0eae2',
  balcony: '#cde2d8',
  living: '#f5e7d2',
  dining: '#f4e3cd',
})
export const roomColor = (kind) => roomColors[kind] ?? '#f1e9dd'
export function tintSide(s, f) {
  return (
    '#' +
    s
      .slice(1)
      .match(/../g)
      .map((k) =>
        Math.round(parseInt(k, 16) * f)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
export function fixturePrisms(item, emit) {
  const transform = ([a, b]) => {
    const [dx, dy] = spin([(a - 0.5) * item.width, (b - 0.5) * item.depth], item.rotation)
    return [item.x + dx, item.y + dy]
  }
  for (const [i, j, z, ww, dd, hh, c] of item.parts ?? parts(item.kind))
    emit(rect2(i, j, ww, dd).map(transform), item.z + z * item.height, hh * item.height, c)
}
// All outward-oriented faces, without projection or painter ordering. The first
// two vertices of a side retain the original footprint edge for the SVG backend.
export function prismSurfaces(p, z, h, emit, { bottom = false } = {}) {
  for (const [a, b] of edges(p))
    emit(
      [
        [...a, z],
        [...b, z],
        [...b, z + h],
        [...a, z + h],
      ],
      'side',
    )
  emit(
    p.map((q) => [...q, z + h]),
    'top',
  )
  if (bottom)
    emit(
      [...p].reverse().map((q) => [...q, z]),
      'bottom',
    )
}
