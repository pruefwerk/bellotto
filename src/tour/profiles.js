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

// Stack scaled rings at [height, radius] stations. Exponent 2 gives an ellipse,
// higher powers yield progressively squarer upholstery and trim. Deform before
// computing normals so tapered legs, bent leaves and pitched backs shade correctly.
export function loft(
  size,
  profile,
  segments,
  power = 2,
  deform = (x, y, z) => [x, y, z],
  caps = true,
) {
  const [w, d, h] = size
  const rim = Array.from({ length: segments }, (_, i) => {
    // A superellipse turns fastest at its corners. Keep the vertex budget
    // fixed by moving samples from the straights towards those diagonals.
    const theta = (i * Math.PI * 2) / segments
    const angle = theta + ((1 - 2 / power) * Math.sin(4 * theta)) / 4
    const x = Math.cos(angle),
      y = Math.sin(angle)
    const r = (Math.abs(x) ** power + Math.abs(y) ** power) ** (-1 / power)
    return [(x * r * w) / 2, (y * r * d) / 2]
  })
  const rings = profile.map(([z, s]) => rim.map(([x, y]) => deform(x * s, y * s, z * h)))
  const positions = [],
    normals = [],
    indices = []
  const end = rings.length - 1
  const diff = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const normal = ([x, y, z], [u, v, w]) => {
    const a = y * w - z * v,
      b = z * u - x * w,
      c = x * v - y * u
    const k = Math.hypot(a, b, c)
    return [a / k, b / k, c / k]
  }
  for (let j = 0; j <= end; j++) {
    const ring = rings[j]
    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments,
        prev = (i + segments - 1) % segments
      const around = diff(ring[next], ring[prev])
      const along = diff(rings[Math.min(j + 1, end)][i], rings[Math.max(j - 1, 0)][i])
      positions.push(...ring[i])
      normals.push(...normal(around, along))
      if (j === end) continue
      const a = j * segments + i,
        b = j * segments + next
      indices.push(a, b, a + segments, b, b + segments, a + segments)
    }
  }
  if (caps)
    for (const j of [0, end]) {
      const ring = rings[j],
        base = positions.length / 3
      const center = deform(0, 0, profile[j][0] * h)
      const first = diff(ring[0], center),
        second = diff(ring[1], center)
      const n = j ? normal(first, second) : normal(second, first)
      positions.push(...center)
      normals.push(...n)
      for (let i = 0; i < segments; i++) {
        positions.push(...ring[i])
        normals.push(...n)
        const a = base + 1 + i,
          b = base + 1 + ((i + 1) % segments)
        indices.push(base, j ? a : b, j ? b : a)
      }
    }
  return { positions, normals, indices }
}
