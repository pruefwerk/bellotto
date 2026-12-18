import { circleProfile, transformLoop, profileGeometry } from './regions.js'
import { check, valid } from './geometry.js'
import { ring, dist } from './polygon.js'
const I = [1, 0, 0, 1, 0, 0]
const num = '[+-]?(?:\\d*\\.\\d+|\\d+\\.?)(?:[eE][+-]?\\d+)?'
const numberRE = new RegExp(num, 'g')
function numbers(text) {
  const values = []
  let end = 0
  for (const m of text.matchAll(numberRE)) {
    check(/^[\s,]*$/.test(text.slice(end, m.index)), 'Invalid numeric list')
    const n = Number(m[0])
    check(Number.isFinite(n), 'Non-finite SVG number')
    values.push(n)
    end = m.index + m[0].length
  }
  check(/^[\s,]*$/.test(text.slice(end)), 'Invalid numeric list')
  return values
}
const multiply = (a, b) => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
]
function transform(text = '') {
  let m = I,
    end = 0
  for (const match of text.matchAll(/([A-Za-z]+)\s*\(([^()]*)\)/g)) {
    check(/^[\s,]*$/.test(text.slice(end, match.index)), 'Invalid transform')
    end = match.index + match[0].length
    const v = numbers(match[2]),
      n = v.length,
      k = match[1]
    let t
    if (k === 'matrix' && n === 6) t = v
    else if (k === 'translate' && [1, 2].includes(n)) t = [1, 0, 0, 1, v[0], v[1] ?? 0]
    else if (k === 'scale' && [1, 2].includes(n)) t = [v[0], 0, 0, v[1] ?? v[0], 0, 0]
    else if (k === 'rotate' && [1, 3].includes(n)) {
      const a = (v[0] * Math.PI) / 180,
        c = Math.cos(a),
        s = Math.sin(a),
        x = v[1] ?? 0,
        y = v[2] ?? 0
      t = [c, s, -s, c, x - c * x + s * y, y - s * x - c * y]
    } else if (['skewX', 'skewY'].includes(k) && n === 1) {
      const x = Math.tan((v[0] * Math.PI) / 180)
      t = k === 'skewX' ? [1, 0, x, 1, 0, 0] : [1, x, 0, 1, 0, 0]
    } else throw Error('Unsupported transform ' + k)
    m = multiply(m, t)
    check(m.every(Number.isFinite), 'Invalid transform')
  }
  check(/^[\s,]*$/.test(text.slice(end)), 'Invalid transform')
  return m
}
function pathPolygon(text) {
  const tokens = []
  let end = 0
  for (const m of text.matchAll(new RegExp('[A-Za-z]|' + num, 'g'))) {
    check(/^[\s,]*$/.test(text.slice(end, m.index)), 'Invalid path')
    tokens.push(m[0])
    end = m.index + m[0].length
  }
  check(/^[\s,]*$/.test(text.slice(end)), 'Invalid path')
  let p = [],
    bulges = [],
    cmd = '',
    x = 0,
    y = 0,
    i = 0
  const loops = []
  const next = () => {
    check(i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]), 'Missing path coordinate')
    const n = Number(tokens[i++])
    check(Number.isFinite(n), 'Invalid path coordinate')
    return n
  }
  while (i < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[i])) cmd = tokens[i++]
    check(/^[MLHVAZmlhvaz]$/.test(cmd), 'Expected straight lines or circular arcs')
    const rel = cmd === cmd.toLowerCase(),
      k = cmd.toUpperCase()
    if (k === 'Z') {
      check(p.length >= 2 && loops.length <= 64, 'Invalid closed path')
      if (dist(p[0], p.at(-1)) < 1e-8) p.pop()
      else bulges.push(0)
      ;[x, y] = p[0]
      loops.push(bulges.some(Boolean) ? { points: p, bulges } : p)
      p = []
      bulges = []
      cmd = ''
      continue
    }
    if (k === 'M') check(!p.length, 'Close each path before moving')
    else check(p.length, 'Path must start with move')
    let bulge = 0
    if (k === 'A') {
      const rx = next(),
        ry = next()
      next()
      const large = next(),
        sweep = next(),
        a = next(),
        b = next()
      check(
        rx === ry && rx > 0 && [large, sweep].every((n) => n === 0 || n === 1),
        'Expected circular SVG arc',
      )
      const X = rel ? x + a : a,
        Y = rel ? y + b : b,
        chord = Math.hypot(X - x, Y - y)
      check(chord > 0, 'Degenerate SVG arc')
      const theta = 2 * Math.asin(Math.min(1, chord / (2 * rx)))
      bulge = (sweep ? 1 : -1) * Math.tan((large ? Math.PI * 2 - theta : theta) / 4)
      x = X
      y = Y
    } else if (k === 'M' || k === 'L') {
      const a = next(),
        b = next()
      x = rel ? x + a : a
      y = rel ? y + b : b
    } else if (k === 'H') {
      const a = next()
      x = rel ? x + a : a
    } else {
      const b = next()
      y = rel ? y + b : b
    }
    if (p.length) bulges.push(bulge)
    p.push([x, y])
    if (k === 'M') cmd = rel ? 'l' : 'L'
  }
  check(!p.length && loops.length, 'Room path must be closed')
  return loops
}
// Deliberately restricted vector interchange: no rendering or executing SVG input.
// Local user units are converted to metres by the explicit scale supplied by the caller.
export function importVector(text, scale) {
  check(typeof text === 'string' && text.length <= 2_000_000, 'SVG input too large')
  text = text.replace(/^\s*<\?xml[^?]*\?>/, '').replace(/<!--[\s\S]*?-->/g, '')
  check(!/<!|<\?|&/.test(text), 'Unsupported XML construct')
  const stack = [],
    out = []
  let end = 0,
    root = false
  for (const m of text.matchAll(/<([^<>]+)>/g)) {
    check(/^\s*$/.test(text.slice(end, m.index)), 'Unexpected SVG text')
    end = m.index + m[0].length
    let raw = m[1].trim()
    if (raw.startsWith('/')) {
      check(stack.length && stack.at(-1).tag === raw.slice(1).trim(), 'Mismatched SVG tag')
      stack.pop()
      continue
    }
    const self = raw.endsWith('/')
    if (self) raw = raw.slice(0, -1).trim()
    const name = /^[A-Za-z][\w-]*/.exec(raw)?.[0]
    check(
      ['svg', 'g', 'rect', 'polygon', 'path', 'circle'].includes(name),
      'Unsupported SVG element ' + name,
    )
    const attrs = Object.create(null)
    const tail = raw.slice(name.length)
    let at = 0
    for (const a of tail.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      check(
        /^\s*$/.test(tail.slice(at, a.index)) && !Object.hasOwn(attrs, a[1]),
        'Invalid or repeated SVG attribute',
      )
      at = a.index + a[0].length
      check(
        !/^on/i.test(a[1]) &&
          !['style', 'href', 'xlink:href', 'clip-path', 'mask', 'filter'].includes(a[1]),
        'Unsupported SVG attribute ' + a[1],
      )
      attrs[a[1]] = a[2] ?? a[3]
    }
    check(/^\s*$/.test(tail.slice(at)), 'Invalid SVG attributes')
    if (name === 'svg') {
      check(!root && !stack.length, 'Expected one SVG root')
      root = true
      check(!attrs.x && !attrs.y, 'Nested SVG viewport unsupported')
    } else check(stack.length && ['svg', 'g'].includes(stack.at(-1).tag), 'Expected SVG container')
    const mat = multiply(stack.at(-1)?.mat ?? I, transform(attrs.transform))
    if (['rect', 'polygon', 'path', 'circle'].includes(name)) {
      const get = (k, def) => {
        const v = attrs[k] === undefined ? [def] : numbers(attrs[k])
        check(v.length === 1 && Number.isFinite(v[0]), 'Invalid ' + k)
        return v[0]
      }
      let p, loops
      if (name === 'rect') {
        const x = get('x', 0),
          y = get('y', 0),
          w = get('width', NaN),
          d = get('height', NaN)
        check(w > 0 && d > 0 && !attrs.rx && !attrs.ry, 'Expected positive rectangular bounds')
        p = [
          [x, y],
          [x + w, y],
          [x + w, y + d],
          [x, y + d],
        ]
      } else if (name === 'path') {
        loops = pathPolygon(attrs.d ?? '')
        check(
          loops.length === 1 || attrs['fill-rule'] === 'evenodd',
          'Compound room paths need evenodd fill',
        )
      } else if (name === 'circle')
        loops = [circleProfile([get('cx', 0), get('cy', 0)], get('r', NaN))]
      else {
        const v = numbers(attrs.points ?? '')
        check(v.length >= 6 && v.length % 2 === 0, 'Invalid polygon')
        p = Array.from({ length: v.length / 2 }, (_, i) => v.slice(i * 2, i * 2 + 2))
      }
      const id = attrs.id ?? 'space' + out.length
      check(valid(id), 'Invalid space id')
      const tx = ([x, y]) => [
        (mat[0] * x + mat[2] * y + mat[4]) * scale,
        (mat[1] * x + mat[3] * y + mat[5]) * scale,
      ]
      const [outer, ...holes] = (loops ?? [p]).map((loop) => {
        if (Array.isArray(loop)) return ring(loop.map(tx))
        const [a, b, c, d] = mat,
          s = a * a + b * b
        check(
          s > 0 && Math.abs(s - c * c - d * d) < 1e-9 * s && Math.abs(a * c + b * d) < 1e-9 * s,
          'Non-uniform transform of circular profile',
        )
        return transformLoop(loop, tx, a * d - b * c < 0)
      })
      const shape = Array.isArray(outer)
        ? { polygon: outer }
        : { profile: outer, polygon: profileGeometry(outer).polygon }
      out.push({
        id,
        kind: attrs['data-kind'] ?? 'empty',
        ...shape,
        ...(holes.length ? { holes } : {}),
        items: [],
      })
      check(out.length <= 2000, 'Too many rooms')
    }
    if (!self) stack.push({ tag: name, mat })
    check(stack.length <= 32, 'SVG nesting too deep')
  }
  check(
    root && !stack.length && /^\s*$/.test(text.slice(end)) && out.length,
    'Invalid or empty SVG plan',
  )
  return out
}
