// Centred, Z-up, full dimensions in metres. Offset an inset cuboid by a sphere.
// Sample each fillet at equal angles. Planar faces need only their four corners.
export function roundedBox(size, radius, segments = 5) {
  if (
    !Array.isArray(size) ||
    size.length !== 3 ||
    !size.every((s) => Number.isFinite(s) && s > 0) ||
    !Number.isFinite(radius) ||
    !Number.isInteger(segments) ||
    segments < 1 ||
    segments > 32
  )
    throw RangeError('Invalid rounded box')

  const r = Math.max(0, Math.min(radius, Math.min(...size) / 2))
  const half = size.map((s) => s / 2 - r)
  // Each pair gives a point on the inset face and its unnormalized offset.
  const samples = half.map((h) => {
    if (!r)
      return [
        [-h, 0],
        [h, 0],
      ]
    const edge = Array.from({ length: segments }, (_, i) =>
      i === 0 ? 1 : Math.tan(((1 - i / segments) * Math.PI) / 4),
    )
    return [
      ...edge.map((t) => [-h, -t]),
      [-h, 0],
      ...(h > 0 ? [[h, 0]] : []),
      ...edge.reverse().map((t) => [h, t]),
    ]
  })

  const positions = [],
    normals = [],
    indices = []
  for (let k = 0; k < 3; k++) {
    for (const sign of [-1, 1]) {
      // Cyclic order has positive winding. Exchange tangents for the opposite face.
      const u = (k + (sign > 0 ? 1 : 2)) % 3
      const v = (k + (sign > 0 ? 2 : 1)) % 3
      const stride = samples[u].length
      const base = positions.length / 3
      const point = [0, 0, 0],
        normal = [0, 0, 0]
      point[k] = half[k] * sign
      normal[k] = sign
      for (const [y, ny] of samples[v]) {
        point[v] = y
        normal[v] = ny
        for (const [x, nx] of samples[u]) {
          point[u] = x
          normal[u] = nx
          const length = Math.hypot(...normal)
          for (let j = 0; j < 3; j++) {
            const n = normal[j] / length
            positions.push(point[j] + n * r)
            normals.push(n)
          }
        }
      }
      for (let j = 1; j < samples[v].length; j++) {
        for (let i = 1; i < stride; i++) {
          const b = base + j * stride + i
          const a = b - stride - 1
          indices.push(a, a + 1, b, a, b, b - 1)
        }
      }
    }
  }
  return { positions, normals, indices }
}
