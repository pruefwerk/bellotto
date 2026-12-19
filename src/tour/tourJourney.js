import { add, sub } from './tourCamera.js'

export function angles(pose) {
  const [x, y, z] = sub(pose.target, pose.eye)
  return [Math.atan2(y, x), Math.atan2(z, Math.hypot(x, y))]
}
export function looking(eye, yaw, pitch, fov) {
  return { eye, target: add(eye, [Math.cos(yaw), Math.sin(yaw), Math.tan(pitch)]), fov }
}
// Ease distance, never XY independently. The interpolated eye remains exactly
// on the swept polyline, even at a tight turn around a door jamb.
export function journey(from, to, path) {
  const lengths = [0]
  for (let i = 1; i < path.length; i++)
    lengths.push(lengths.at(-1) + Math.hypot(...sub(path[i], path[i - 1])))
  const length = lengths.at(-1)
  const [yaw, pitch] = angles(from),
    [end, tilt] = angles(to)
  const delta = Math.atan2(Math.sin(end - yaw), Math.cos(end - yaw))
  const duration = Math.max(0.35, length / 1.5, Math.abs(delta) / 1.45) * 1000
  function at(fraction) {
    if (fraction <= 0) return from
    if (fraction >= 1) return to
    // Constant speed between a short acceleration and braking interval.
    const ramp = 0.16
    const t =
      (fraction < ramp
        ? fraction ** 2 / (2 * ramp)
        : fraction > 1 - ramp
          ? 1 - ramp - (1 - fraction) ** 2 / (2 * ramp)
          : fraction - ramp / 2) /
      (1 - ramp)
    const distance = t * length
    let i = 1
    while (i < path.length - 1 && lengths[i] < distance) i++
    const eye = length
      ? add(
          path[i - 1],
          sub(path[i], path[i - 1]),
          (distance - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1),
        )
      : path[0]
    const s = t * t * (3 - 2 * t)
    return looking(
      eye,
      yaw + delta * s,
      pitch + (tilt - pitch) * s,
      from.fov + (to.fov - from.fov) * s,
    )
  }
  return { length, duration, at }
}
