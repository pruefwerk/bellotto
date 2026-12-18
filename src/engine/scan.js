import { normalizeRegion } from './regions.js'
import { dist, ring, area, turn } from './polygon.js'
import { check } from './geometry.js'
import { importPlan } from '../renderers/interior.js'

export function calibratePlan(a, b, metres) {
  check(
    [a, b].every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) &&
      Number.isFinite(metres) &&
      metres > 0 &&
      dist(a, b) >= 1,
    'Choose two distinct calibration points and a positive length',
  )
  return metres / dist(a, b)
}
// Bridge only short horizontal or vertical breaks bracketed by dark ink.
// Use the original thresholded pixels for both passes so repairs never cascade.
function bridge(ink, w, h, gap, diagonal) {
  const result = ink.slice()
  function line(start, n, step, limit = gap) {
    let last = -1
    for (let i = 0; i < n; i++)
      if (ink[start + i * step]) {
        if (last >= 0 && i - last - 1 <= limit)
          for (let k = last + 1; k < i; k++) result[start + k * step] = 1
        last = i
      }
  }
  for (let y = 0; y < h; y++) line(y * w, w, 1)
  for (let x = 0; x < w; x++) line(x, h, w)
  if (diagonal) {
    // Sample both diagonal families. Cap gap lengths in Euclidean pixels.
    for (const sign of [-1, 1]) {
      const ray = (x, y) =>
        line(
          y * w + x,
          Math.min(h - y, sign > 0 ? w - x : x + 1),
          w + sign,
          Math.floor(gap / Math.SQRT2),
        )
      for (let x = 0; x < w; x++) ray(x, 0)
      for (let y = 1; y < h; y++) ray(sign > 0 ? 0 : w - 1, y)
    }
  }
  return result
}
function pixels({ data, width: w, height: h }) {
  check(
    Number.isSafeInteger(w) &&
      Number.isSafeInteger(h) &&
      w >= 3 &&
      h >= 3 &&
      w * h <= 4_194_304 &&
      data?.length === w * h * 4,
    'Expected RGBA image up to 4194304 pixels',
  )
}
// Inverse project a quadrilateral onto a calibrated rectangle. The caller
// chooses output aspect ratio and supplies TL, TR, BR and BL pixel centres.
export function rectifyPlan(image, corners, width, height) {
  pixels(image)
  const { width: w, height: h, data } = image
  check(
    [width, height].every((x) => Number.isSafeInteger(x) && x >= 3) && width * height <= 4194304,
    'Invalid output image',
  )
  check(
    Array.isArray(corners) &&
      corners.length === 4 &&
      corners.every(
        (a, i) =>
          Array.isArray(a) &&
          a.length === 2 &&
          a.every(Number.isFinite) &&
          a[0] >= 0 &&
          a[0] < w &&
          a[1] >= 0 &&
          a[1] < h &&
          turn(a, corners[(i + 1) % 4], corners[(i + 2) % 4]) > 1e-6,
      ),
    'Expected four convex clockwise pixel corners',
  )
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = corners
  const ax = x1 - x2,
    bx = x3 - x2,
    cx = x0 - x1 + x2 - x3,
    ay = y1 - y2,
    by = y3 - y2,
    cy = y0 - y1 + y2 - y3
  const det = ax * by - ay * bx,
    g = (cx * by - cy * bx) / det,
    k = (cy * ax - cx * ay) / det
  const out = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1),
        v = y / (height - 1),
        d = 1 + g * u + k * v
      const X = Math.min(
        w - 1,
        Math.max(0, (x0 + ((1 + g) * x1 - x0) * u + ((1 + k) * x3 - x0) * v) / d),
      )
      const Y = Math.min(
        h - 1,
        Math.max(0, (y0 + ((1 + g) * y1 - y0) * u + ((1 + k) * y3 - y0) * v) / d),
      )
      const i = Math.floor(X),
        j = Math.floor(Y),
        p = X - i,
        q = Y - j
      for (let c = 0; c < 4; c++) {
        const sample = (t) =>
          (1 - p) * data[4 * (t * w + i) + c] + p * data[4 * (t * w + Math.min(i + 1, w - 1)) + c]
        out[4 * (y * width + x) + c] = (1 - q) * sample(j) + q * sample(Math.min(j + 1, h - 1))
      }
    }
  return { width, height, data: out }
}
function binarize(data, w, h, threshold, adaptive, invert) {
  const ink = new Uint8Array(w * h),
    stride = w + 1
  const integral = adaptive ? new Float64Array(stride * (h + 1)) : null
  const light = (i) => {
    const k = i * 4,
      t =
        ((255 - (data[k] * 0.2126 + data[k + 1] * 0.7152 + data[k + 2] * 0.0722)) * data[k + 3]) /
        255
    return invert ? t : 255 - t
  }
  const radius = adaptive?.radius ?? 24,
    contrast = adaptive?.contrast ?? 18
  check(
    Number.isInteger(radius) &&
      radius >= 1 &&
      radius <= 512 &&
      Number.isFinite(contrast) &&
      contrast > 0 &&
      contrast < 255,
    'Invalid adaptive threshold',
  )
  if (integral)
    for (let y = 0; y < h; y++) {
      let sum = 0
      for (let x = 0; x < w; x++) {
        sum += light(y * w + x)
        integral[(y + 1) * stride + x + 1] = sum + integral[y * stride + x + 1]
      }
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let t = threshold
      if (integral) {
        const a = Math.max(0, x - radius),
          b = Math.max(0, y - radius),
          c = Math.min(w, x + radius + 1),
          d = Math.min(h, y + radius + 1)
        t =
          (integral[d * stride + c] +
            integral[b * stride + a] -
            integral[b * stride + c] -
            integral[d * stride + a]) /
            ((c - a) * (d - b)) -
          contrast
      }
      ink[y * w + x] = light(y * w + x) < t ? 1 : 0
    }
  return ink
}
function retouch(mask, w, h, strokes) {
  let cost = 0
  check(Array.isArray(strokes) && strokes.length <= 512, 'Too many strokes')
  for (const { mode, points, width = 5 } of strokes) {
    check(
      ['ink', 'erase'].includes(mode) &&
        Number.isFinite(width) &&
        width >= 1 &&
        width <= 256 &&
        Array.isArray(points) &&
        points.length &&
        points.length <= 8192 &&
        points.every((q) => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)),
      'Invalid repair stroke',
    )
    const r = width / 2
    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i],
        [a, b] = points[Math.max(0, i - 1)],
        dx = x - a,
        dy = y - b
      const l = Math.max(0, Math.floor(Math.min(a, x) - r)),
        t = Math.max(0, Math.floor(Math.min(b, y) - r))
      const right = Math.min(w, Math.ceil(Math.max(a, x) + r)),
        bottom = Math.min(h, Math.ceil(Math.max(b, y) + r))
      if (right <= l || bottom <= t) continue
      check((cost += (right - l) * (bottom - t)) <= 32000000, 'Repair pixel budget exceeded')
      for (let v = t; v < bottom; v++)
        for (let u = l; u < right; u++) {
          const X = u + 0.5 - a,
            Y = v + 0.5 - b,
            f = Math.min(1, Math.max(0, (dx * X + dy * Y) / (dx * dx + dy * dy || 1)))
          if ((X - f * dx) ** 2 + (Y - f * dy) ** 2 <= r * r)
            mask[v * w + u] = mode === 'ink' ? 1 : 0
        }
    }
  }
}
function simplify(path, tolerance) {
  const stack = [[0, path.length - 1]],
    keep = new Set([0, path.length - 1])
  while (stack.length) {
    const [a, b] = stack.pop(),
      [x, y] = path[a],
      dx = path[b][0] - x,
      dy = path[b][1] - y
    let best = tolerance,
      cut = -1
    for (let i = a + 1; i < b; i++) {
      const u = path[i][0] - x,
        v = path[i][1] - y
      const t = Math.max(0, Math.min(1, (u * dx + v * dy) / (dx * dx + dy * dy || 1)))
      const d = Math.hypot(u - t * dx, v - t * dy)
      if (d > best) {
        best = d
        cut = i
      }
    }
    if (cut >= 0) {
      check(keep.size < 513, 'Contour too detailed')
      keep.add(cut)
      stack.push([a, cut], [cut, b])
    }
  }
  return path.filter((_, i) => keep.has(i)).slice(0, -1)
}
// Trace the directed boundary between white cells and ink. A corner with
// multiple successors is ambiguous. Interior islands are diagnosed explicitly.
function contour(queue, n, mask, w, tolerance, minHolePixels) {
  const edges = new Map(),
    W = w + 1
  const edge = (a, b) => {
    check(!edges.has(a) && edges.size < 16384, 'Ambiguous or excessive boundary')
    edges.set(a, b)
  }
  for (let i = 0; i < n; i++) {
    const p = queue[i],
      a = p + Math.floor(p / w)
    if (mask[p - w] === 1) edge(a, a + 1)
    if (mask[p + 1] === 1) edge(a + 1, a + W + 1)
    if (mask[p + w] === 1) edge(a + W + 1, a + W)
    if (mask[p - 1] === 1) edge(a + W, a)
  }
  const loops = []
  while (edges.size) {
    const start = edges.keys().next().value
    let k = start
    const path = []
    do {
      path.push([k % W, Math.floor(k / W)])
      const next = edges.get(k)
      check(next !== undefined, 'Broken boundary')
      edges.delete(k)
      k = next
    } while (k !== start)
    loops.push(path)
  }
  const outer = loops.filter((p) => area(p) > 0)
  check(outer.length === 1, 'Ambiguous component')
  const p = outer[0],
    inner = loops.filter((q) => area(q) <= -minHolePixels)
  const islandPixels = Math.max(0, Math.round(area(p) + inner.reduce((s, q) => s + area(q), 0)) - n)
  for (const error of [tolerance, tolerance / 2, 0]) {
    try {
      const simplifyLoop = (q) => ring(simplify([...q, q[0]], error))
      const region = { polygon: simplifyLoop(p), holes: inner.map(simplifyLoop) }
      normalizeRegion(region)
      return { shape: region.polygon, holes: region.holes, islandPixels }
    } catch (e) {
      if (!error) throw e
    }
  }
}
export function tracePlan(
  { data, width: w, height: h },
  {
    metresPerPixel,
    threshold = 150,
    gap = 0,
    minPixels = 100,
    simplifyPixels = 1.5,
    adaptive = false,
    invert = false,
    diagonal = false,
    strokes = [],
    minHolePixels,
  } = {},
) {
  pixels({ data, width: w, height: h })
  check(
    minHolePixels === undefined || (Number.isSafeInteger(minHolePixels) && minHolePixels >= 1),
    'Expected a positive minimum hole area',
  )
  check(
    Number.isFinite(metresPerPixel) &&
      metresPerPixel > 0 &&
      Number.isInteger(threshold) &&
      threshold >= 1 &&
      threshold <= 254 &&
      Number.isInteger(gap) &&
      gap >= 0 &&
      gap <= 128 &&
      Number.isInteger(minPixels) &&
      minPixels > 0 &&
      Number.isFinite(simplifyPixels) &&
      simplifyPixels >= 0 &&
      simplifyPixels <= 32,
    'Invalid calibration or tracing parameters',
  )
  const ink = binarize(data, w, h, threshold, adaptive, invert),
    queue = new Int32Array(w * h)
  retouch(ink, w, h, strokes)
  const mask = gap ? bridge(ink, w, h, gap, diagonal) : ink,
    features = [],
    warnings = []
  let rejected = 0,
    ignored = 0,
    vertices = 0
  function visit(i, n) {
    if (mask[i] === 0) {
      mask[i] = 2
      queue[n++] = i
    }
    return n
  }
  for (let seed = 0; seed < w * h; seed++)
    if (!mask[seed]) {
      let n = visit(seed, 0),
        outside = false
      for (let j = 0; j < n; j++) {
        const p = queue[j],
          x = p % w
        if (x === 0 || x === w - 1 || p < w || p >= w * (h - 1)) outside = true
        if (x > 0) n = visit(p - 1, n)
        if (x < w - 1) n = visit(p + 1, n)
        if (p >= w) n = visit(p - w, n)
        if (p < w * (h - 1)) n = visit(p + w, n)
      }
      if (outside) continue
      if (n < minPixels) {
        ignored++
        continue
      }
      check(features.length + rejected < 128, 'Too many enclosed regions, increase minimum size')
      let traced
      try {
        traced = contour(queue, n, mask, w, simplifyPixels, minHolePixels ?? Infinity)
      } catch (e) {
        warnings.push(e.message)
        rejected++
        continue
      }
      const { shape, holes, islandPixels } = traced
      check((vertices += shape.length + holes.flat().length) <= 4096, 'Drawing too complex')
      const id = 'room' + (features.length + 1)
      if (islandPixels)
        warnings.push(id + ' includes ' + islandPixels + ' enclosed pixels of unclassified marks')
      const coordinates = [shape, ...holes].map((loop) =>
        loop.map((p) => p.map((x) => +(x * metresPerPixel).toFixed(8))),
      )
      features.push({
        geometry: { type: 'Polygon', coordinates },
        properties: { id, name: 'Room ' + (features.length + 1), kind: 'empty' },
      })
    }
  check(features.length, 'No usable closed rooms. Adjust threshold, gaps or scale.')
  const document = importPlan({
    type: 'FeatureCollection',
    features,
    source: 'inferred',
    name: 'Traced plan',
  })
  return { document, warnings, ignored, rejected, metresPerPixel }
}
