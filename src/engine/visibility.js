// Orthographic ray test in screen space against triangulated opaque faces.
export function occluded(scene, ref, xy, view) {
  if (!scene.faces || view === 'plan') return false
  const x = xy[0] - scene.tx,
    y = xy[1] - scene.ty
  const depth = ([x, y, z]) =>
    view === 'elevation' ? y : x + y + (view === 'site-exploded' ? 2 * z : z)
  const target = scene.depthOf ? scene.depthOf(ref) : depth(ref.position)
  for (const { pts, points, depths } of scene.faces) {
    const [a, b] = pts[0]
    for (let i = 1; i < pts.length - 1; i++) {
      const [c, d] = pts[i],
        [e, f] = pts[i + 1]
      const det = (d - f) * (a - e) + (e - c) * (b - f)
      if (Math.abs(det) < 0.001) continue
      const u = ((d - f) * (x - e) + (e - c) * (y - f)) / det
      const v = ((f - b) * (x - e) + (a - e) * (y - f)) / det
      if (u < -0.00001 || v < -0.00001 || u + v > 1.00001) continue
      const at = (j) => (depths ? depths[j] : depth(points[j]))
      if (u * at(0) + v * at(i) + (1 - u - v) * at(i + 1) > target + 0.003) return true
    }
  }
  return false
}
