export const sub = (a, b) => a.map((v, i) => v - b[i])
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const unit = (a) => {
  const d = Math.hypot(...a)
  if (!(d > 0)) throw Error('Degenerate direction')
  return a.map((v) => v / d)
}
export const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k)
export const center = (b) => b.slice(0, 3).map((v, i) => (v + b[i + 3]) / 2)
export const extent = (b) => sub(b.slice(3), b)
export function encompass(boxes) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  for (const q of boxes)
    for (let i = 0; i < 3; i++) {
      b[i] = Math.min(b[i], q[i])
      b[i + 3] = Math.max(b[i + 3], q[i + 3] ?? q[i])
    }
  return b
}
export function orbitPose(
  bounds,
  exterior,
  aspect = 1.6,
  azimuth = 0.48,
  elevation = exterior ? 0.44 : 0.97,
  zoom = 1,
) {
  const fov = exterior ? 39 : 38,
    target = center(bounds)
  const dir = [
    Math.sin(azimuth) * Math.cos(elevation),
    Math.cos(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
  ]
  const right = unit(cross(dir, [0, 0, 1])),
    up = cross(dir, right)
  const t = Math.tan((fov * Math.PI) / 360)
  let distance = 0
  for (let k = 0; k < 8; k++) {
    const corner = target.map((v, i) => bounds[i + ((k >> i) & 1) * 3] - v)
    distance = Math.max(
      distance,
      dot(dir, corner) +
        Math.max(Math.abs(dot(right, corner)) / aspect, Math.abs(dot(up, corner))) / t,
    )
  }
  return { target, eye: add(target, dir, (distance * 1.07) / zoom), fov }
}
// One basis for clip space, CSS-space labels, and the analytic inverse camera ray.
export function perspective({ eye, target, fov }, width, height, bounds, near = 0.05) {
  const forward = unit(sub(target, eye)),
    right = unit(cross(forward, [0, 0, 1])),
    up = cross(right, forward)
  const far = Math.max(
    15,
    Math.hypot(...extent(bounds)) * 2 + Math.hypot(...sub(eye, center(bounds))),
  )
  const m = 1 / Math.tan((fov * Math.PI) / 360),
    lens = [(m * height) / width, m]
  function project(point) {
    const v = sub(point, eye),
      depth = dot(v, forward)
    if (depth < near || depth > far) return null
    return [
      ((1 + (lens[0] * dot(right, v)) / depth) * width) / 2,
      ((1 - (lens[1] * dot(up, v)) / depth) * height) / 2,
      depth,
    ]
  }
  function ray(x, y) {
    return unit(
      add(
        add(forward, right, ((2 * x) / width - 1) / lens[0]),
        up,
        (1 - (2 * y) / height) / lens[1],
      ),
    )
  }
  return { eye, forward, right, up, lens, near, far, project, ray }
}
