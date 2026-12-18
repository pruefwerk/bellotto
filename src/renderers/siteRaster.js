// Bounded software reference for site and apartment triangle streams. Used by the
// lab when explicitly selected; not advertised as a production GPU substitute.
import { meshStreams } from '../engine/siteMesh.js'
import { check } from '../engine/geometry.js'
import { meshCamera, sortTranslucent } from '../engine/mesh.js'
export function rasterSite(mesh, rotation, width, height) {
  check(
    Number.isSafeInteger(width) &&
      Number.isSafeInteger(height) &&
      width > 0 &&
      height > 0 &&
      width * height <= 1_048_576,
    'CPU reference pixel budget exceeded',
  )
  check(
    !mesh.transparent.length || mesh.opaqueCount !== undefined,
    'CPU site reference supports opaque surfaces only',
  )
  const camera = meshCamera(mesh, rotation, width, height),
    pixels = new Uint8ClampedArray(width * height * 4),
    depth = new Float32Array(width * height)
  depth.fill(1)
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = 251
    pixels[i + 1] = 252
    pixels[i + 2] = 254
    pixels[i + 3] = 255
  }
  let work = 0,
    painted = 0
  function raster(data, blend) {
    const point = (i) => {
      const [x, y, z] = camera.clip(data.subarray(i, i + 3))
      return [((x + 1) * width) / 2, ((1 - y) * height) / 2, z]
    }
    for (let i = 0; i < data.length; i += 21) {
      const a = point(i),
        b = point(i + 7),
        c = point(i + 14),
        ex = b[0] - a[0],
        ey = b[1] - a[1],
        fx = c[0] - a[0],
        fy = c[1] - a[1],
        det = ex * fy - ey * fx
      if (det <= 1e-8) continue
      const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))),
        x1 = Math.min(width, Math.ceil(Math.max(a[0], b[0], c[0]))),
        y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))),
        y1 = Math.min(height, Math.ceil(Math.max(a[1], b[1], c[1])))
      if (x1 <= x0 || y1 <= y0) continue
      work += (x1 - x0) * (y1 - y0)
      check(work <= 80_000_000, 'CPU reference work budget exceeded')
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const dx = x + 0.5 - a[0],
            dy = y + 0.5 - a[1],
            u = (dx * fy - dy * fx) / det,
            v = (ex * dy - ey * dx) / det
          if (u < 0 || v < 0 || u + v > 1) continue
          const z = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]),
            k = y * width + x
          if (z > depth[k] + 1e-7 || z < -1) continue
          const p = k * 4
          if (blend) {
            // RGBA8 framebuffer. Round the two blend products independently.
            const alpha = Math.round(255 * data[i + 6]) / 255
            for (let j = 0; j < 3; j++)
              pixels[p + j] =
                Math.round(255 * data[i + j + 3] * alpha) + Math.round(pixels[p + j] * (1 - alpha))
          } else {
            depth[k] = z
            pixels[p] = 255 * data[i + 3]
            pixels[p + 1] = 255 * data[i + 4]
            pixels[p + 2] = 255 * data[i + 5]
          }
          painted++
        }
    }
  }
  for (const chunk of meshStreams(mesh)) raster(chunk.opaque, false)
  if (mesh.transparent.length) raster(sortTranslucent(mesh, camera), true)
  return { pixels, depth, camera, work, painted, width, height }
}
