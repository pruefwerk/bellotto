import { facadePanels } from './facade.js'
import { equipmentSVG } from './equipment.js'
import { stack, outlines } from '../engine/layout.js'
import { world, bounds, shape } from '../engine/geometry.js'
import { tree, defs } from './symbols.js'
import { escape } from '../engine/model.js'

import { architecturalEdges } from '../engine/boundary.js'
import { unionWings, paintOrder } from '../engine/solid.js'
const round = (x) => Math.round(x * 100) / 100
export function campus(c, o, pen) {
  const plan = o.view === 'plan',
    front = o.view === 'elevation',
    explode = o.view === 'site-exploded'
  const project = ([x, y, z]) =>
    plan ? [x * 10, y * 10] : front ? [x * 10, -z * 10] : [(x - y) * 8.66, (x + y) * 5 - z * 10]
  const origin = project(world(c.base, [0, 0, 0]))
  const P = (point) => project(point).map((u, i) => round(u - origin[i]))
  let minX = 0,
    maxX = 0,
    minY = 0,
    maxY = 0
  const touch = ([x, y]) => {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  let svg = pen ? '' : defs()
  const overview =
    o.detail === 'overview' || (o.detail !== 'full' && c.volumes.length > 60 && o.zoom < 1.5)
  const simple = overview || pen?.sparse
  const faces = []
  const mounts = new Map()
  let picks
  function poly(points, fill, stroke = '#869ab0', sw = 0.75, solid = false, role = 'wall') {
    const pts = points.map(P)
    pts.forEach(touch)
    if (solid && !plan) faces.push({ pts, points })
    if (pen) {
      svg += pen.face({
        points: pts,
        role,
        source: fill,
        edge: stroke,
        width: sw,
        shade: role === 'shadow',
      })
      return
    }
    svg +=
      '<polygon points="' +
      pts.join(' ') +
      '" fill="' +
      fill +
      '" stroke="' +
      stroke +
      '" stroke-width="' +
      sw +
      '" stroke-linejoin="round"/>'
  }
  function line(a, b, stroke = '#8496ac', width = 0.8) {
    if (pen) {
      svg += pen.line([P(a), P(b)], width, stroke === '#f4f8fc' ? 'light' : 'detail')
      return
    }
    svg +=
      '<polyline points="' +
      P(a) +
      ' ' +
      P(b) +
      '" stroke="' +
      stroke +
      '" stroke-width="' +
      width +
      '" fill="none"/>'
  }
  const quad = (e, z = 0) =>
    [
      [0, 0],
      [e.w, 0],
      [e.w, e.d],
      [0, e.d],
    ].map(([x, y]) => world(e, [x, y, z]))
  const group = (e) => {
    svg += '<g data-element="' + e.id + '"><title>' + escape(e.owner.name ?? e.id) + '</title>'
  }
  const colors = {
    lawn: '#cfe2d1',
    water: '#99c7df',
    road: '#acbac7',
    parking: '#c2ccd5',
    path: '#e5daca',
  }
  const ground = quad(c.base)
  if (!front && !o.transparent) poly(ground, '#eaf0e8', '#c5d3cf', 0.75, false, 'ground')
  else ground.map(P).forEach(touch)
  const trees = []
  for (const a of c.doc.features) {
    const e = c.get(a.id)
    if (a.kind === 'tree') {
      trees.push(e)
      continue
    }
    if (front) continue
    group(e)
    poly(quad(e), colors[e.kind], '#ffffff', 1, false, a.kind)
    if (a.kind === 'road' || a.kind === 'parking') {
      const wide = e.w > e.d,
        n = Math.min(300, Math.max(1, Math.floor(Math.max(e.w, e.d) / 3)))
      for (let j = 0; j < n; j++) {
        const parking = a.kind === 'parking'
        const q = (u, v) => world(e, wide ? [e.w * u, e.d * v, 0] : [e.w * v, e.d * u, 0])
        line(
          q(j / n, parking ? 0 : 0.5),
          q((j + (parking ? 0 : 0.55)) / n, parking ? 1 : 0.5),
          '#ffffff',
          1.5,
        )
      }
    }
    svg += '</g>'
  }
  if (pen && !front && !plan && !explode && !o.transparent)
    for (const v of c.volumes) {
      if (v.z !== 0) continue
      for (const loop of outlines(v)) {
        const floor = loop.map((q) => P(world(v, [...q, 0])))
        svg += pen.shade(
          floor.map(([x, y]) => [x + 14, y + 3]),
          0.19,
        )
      }
    }
  const dz = (z) => (explode ? z * 2 : z)
  function buildingPart(v) {
    const a = v.a,
      top = dz(v.z + v.h),
      pt = (x, y, z) => world(v, [x, y, z - v.z])
    const [x, y, , X, Y] = bounds(v)
    group(v)
    if (!plan) {
      const windows = '#b0c9df'
      if (overview && !explode) {
        const z = v.z
        poly(
          [
            [x, Y, z],
            [X, Y, z],
            [X, Y, top],
            [x, Y, top],
          ],
          '#e6ecf3',
          '#899eb3',
          0.75,
          true,
        )
        if (!front)
          poly(
            [
              [X, y, z],
              [X, Y, z],
              [X, Y, top],
              [X, y, top],
            ],
            '#aabed2',
            '#899eb3',
            0.75,
            true,
          )
        for (let i = 0; i < v.model.floors.length; i++) {
          line(
            [x + 1, Y, z + stack(v.model.floors.slice(0, i)) + 1.6],
            [X - 1, Y, z + stack(v.model.floors.slice(0, i)) + 1.6],
            '#91abc1',
            3,
          )
        }
      } else
        for (let i = 0; i < v.model.floors.length; i++) {
          const z = dz(v.z + stack(v.model.floors.slice(0, i))),
            height = v.model.floors[i].height ?? 3
          for (const [len, side] of [
            [X - x, false],
            [Y - y, true],
          ]) {
            if (front && side) continue
            const t = (u, h) =>
              side ? [X, y + u, z + h * (height / 3)] : [x + u, Y, z + h * (height / 3)]
            const panel = (l, r, b, h, color, solid = false) =>
              poly(
                [t(l, b), t(r, b), t(r, h), t(l, h)],
                color,
                '#899eb3',
                0.55,
                solid,
                solid ? (side ? 'shadow' : 'wall') : color === '#495f79' ? 'wood' : 'glass',
              )
            panel(0, len, 0, 3, side ? '#aabed2' : '#e6ecf3', true)
            const n = Math.min(60, Math.max(1, Math.round(len / 3)))
            for (let j = 0; j < n; j++) {
              const mid = (len * (j + 0.5)) / n,
                w = Math.min(0.99, (len / n) * 0.34)
              panel(mid - w, mid + w, 0.66, 2.38, side ? '#6584a2' : windows)
              if (!simple) {
                line(t(mid, 0.66), t(mid, 2.38), '#f4f8fc', 1.1)
                line(t(mid - w, 1.9), t(mid + w, 1.9), '#f4f8fc', 0.75)
                line(t(mid - w - 0.08, 0.61), t(mid + w + 0.08, 0.61), '#6b819a', 1.25)
              }
            }
            if (pen && i === v.model.floors.length - 1)
              svg += pen.shade([t(0, 3), t(len, 3), t(len, 2.38), t(0, 2.49)].map(P), 0.24)
            if (!i && !v.z && !side) {
              panel(len / 2 - 1.08, len / 2 + 1.08, 0, 2.55, '#495f79')
              line(t(len / 2, 0), t(len / 2, 2.55), '#cadce7')
            }
          }
          if (explode) poly(quad(v, z + height - v.z), '#eaf1f7')
        }
    }
    const roof = (u, t, lift = 0) => pt(u * v.w, t * v.d, top + shape(a, u * v.w, t * v.d) + lift)
    const flat = ['flat', 'terrace', 'green'].includes(a.roof)
    const ys =
      a.roof === 'sawtooth'
        ? [0, 0.68 / 3, 1 / 3, 1.68 / 3, 2 / 3, 2.68 / 3, 1]
        : a.roof === 'mansard'
          ? [0, 0.25, 0.75, 1]
          : [0, 0.5, 1]
    if (!flat && !plan) {
      for (const u of [0, 1])
        for (let i = 1; i < ys.length; i++) {
          const lo = ys[i - 1],
            hi = ys[i]
          poly(
            [pt(v.w * u, v.d * lo, top), pt(v.w * u, v.d * hi, top), roof(u, hi), roof(u, lo)],
            '#becdde',
          )
        }
      for (const j of [0, 1])
        poly([pt(0, v.d * j, top), pt(v.w, v.d * j, top), roof(1, j), roof(0, j)], '#dce5ed')
    }
    const hip = ['pitched', 'halfHip', 'mansard'].includes(a.roof)
    const xs = hip ? (overview ? 4 : 18) : 1
    for (let i = 1; i < ys.length; i++)
      for (let j = 0; j < xs; j++) {
        const lo = ys[i - 1],
          hi = ys[i],
          u = j / xs,
          U = (j + 1) / xs
        const color = flat
          ? a.roof === 'green'
            ? '#86ac8e'
            : '#cbd7e2'
          : i % 2
            ? '#475d79'
            : '#758da7'
        poly(
          [roof(u, lo), roof(U, lo), roof(U, hi), roof(u, hi)],
          color,
          hip ? color : '#6c8198',
          0.7,
          true,
          a.roof === 'green' ? 'leaf' : 'roof',
        )
        if (!flat && !simple)
          for (let k = 0; k < (hip ? 1 : 14); k++) {
            const t = u + k / (hip ? 1 : 14)
            line(roof(t, lo), roof(t, hi), '#9db0c3', 0.57)
          }
      }
    if (a.roof === 'terrace') {
      poly([roof(0.62, 0.06), roof(0.94, 0.06), roof(0.94, 0.93), roof(0.62, 0.93)], '#d7bc9d')
      for (let i = 0; i <= 7; i++)
        line(roof(0.94, 0.06 + i * 0.124), roof(0.94, 0.06 + i * 0.124, 1))
      line(roof(0.94, 0.06, 1), roof(0.94, 0.93, 1), '#48637e', 1.5)
    }
    if (!overview && v.model.equipment.includes('solar')) {
      const lo = a.roof === 'sawtooth' ? 0.35 : 0.51,
        hi = a.roof === 'sawtooth' ? 0.55 : 0.87
      const row = (t) => lo + t * (hi - lo)
      for (let i = 0; i < 5; i++)
        for (let j = 0; j < 3; j++) {
          const x = 0.28 + i * 0.064,
            y = row(j / 3),
            Y = row((j + 1) / 3)
          poly(
            [
              roof(x, y, 0.18),
              roof(x + 0.064, y, 0.18),
              roof(x + 0.064, Y, 0.18),
              roof(x, Y, 0.18),
            ],
            '#244f7b',
            '#c4e1f3',
            0.7,
            false,
            'metal',
          )
        }
    }
    if (!overview && flat && v.model.equipment.includes('ventilation')) {
      poly([roof(0.16, 0.15), roof(0.31, 0.15), roof(0.31, 0.37), roof(0.16, 0.37)], '#70829b')
      for (let j = 0; j < 5; j++)
        line(roof(0.17, 0.17 + j * 0.04), roof(0.3, 0.17 + j * 0.04), '#e3eff6')
    }
    svg += '</g>'
  }
  // The byte representation of a wing depends on the projected site origin.
  // Cache only one variant per immutable wing. Global order remains a site
  // decision, and the final translate is deliberately outside this fragment.
  const key = c.art ? JSON.stringify([origin, o.view, o.style, overview]) : null
  function wingArtwork(v) {
    if (!c.art) return buildingPart(v)
    const { artwork, cache } = c.art
    const saved = artwork.get(v)
    if (saved?.key === key) {
      cache.wingReuses++
      svg += saved.svg
      touch(saved.lo)
      touch(saved.hi)
      for (const f of saved.faces) faces.push(f)
      return
    }
    const prefix = svg,
      start = faces.length,
      lo = [minX, minY],
      hi = [maxX, maxY]
    svg = ''
    minX = minY = maxX = maxY = 0
    buildingPart(v)
    artwork.set(v, { svg, key, lo: [minX, minY], hi: [maxX, maxY], faces: faces.slice(start) })
    cache.wingBuilds++
    svg = prefix + svg
    touch(lo)
    touch(hi)
  }
  // Painter order for non-intersecting axis-aligned volumes, including stacked wings.
  const parts = [...c.volumes, ...trees],
    boxes = parts.map(bounds),
    before = parts.map(() => []),
    seen = new Set()
  for (let i = 0; i < parts.length; i++)
    for (let j = 0; j < parts.length; j++) {
      if (i === j) continue
      const a = boxes[i],
        b = boxes[j]
      const axes = plan ? [2] : front ? [1, 2] : [0, 1, 2]
      if (axes.some((k) => a[k + 3] <= b[k]) && !axes.some((k) => b[k + 3] <= a[k]))
        before[j].push(i)
    }
  const solidIds = new Set(
    c.volumes
      .filter(
        (v) =>
          o.solid ||
          v.a.footprint ||
          v.a.facade ||
          v.a.roofCuts ||
          v.a.facadeOpenings ||
          v.a.mounts ||
          v.a.model.floors.some((f) => f.plate) ||
          v.a.roofAxis === 'y' ||
          v.owner.rotation % 90,
      )
      .map((v) => v.owner.id),
  )
  const drawn = new Set()
  if (solidIds.size) picks = []
  function paint(i) {
    if (seen.has(i)) return
    seen.add(i)
    before[i].forEach(paint)
    const part = parts[i]
    if (part.kind === 'tree') {
      const [x, y] = P(world(part, [part.w / 2, part.d / 2, 0]))
      touch([x, y - 50])
      group(part)
      svg += pen
        ? pen.tree(x, y, plan)
        : plan
          ? '<circle cx="' + x + '" cy="' + y + '" r="13" fill="#85ac91" stroke="#548678"/>'
          : tree(x, y, 0.31)
      svg += '</g>'
    } else if (solidIds.has(part.owner.id)) {
      if (!drawn.has(part.owner.id)) {
        drawn.add(part.owner.id)
        drawShell([part.owner])
      }
    } else {
      wingArtwork(part)
      if (picks) {
        const bottom = quad(part, dz(part.z) - part.z).map(P),
          top = quad(part, dz(part.z + part.h) - part.z).map(P)
        picks.push({ id: part.id, pts: top })
        if (!plan)
          for (let k = 0; k < 4; k++) {
            const j = (k + 1) % 4
            picks.push({ id: part.id, pts: [bottom[k], bottom[j], top[j], top[k]] })
          }
      }
    }
  }
  function drawShell(buildings) {
    const dir = plan ? [0, 0, 1] : front ? [0, 1, 0] : [1, 1, 1]
    const all = buildings.flatMap((b) => {
      const fs = (c.art?.shell ?? unionWings)(b)
      const rows = fs.map((f) => ({
        ...f,
        owner: {
          building: b.id,
          wing: b.id + '/' + f.owner,
          b,
          w: b.wings.find((w) => w.id === f.owner),
          lines: [],
        },
      }))
      if (b.wings.length > 1 || b.wings.some((w) => ['sawtooth', 'butterfly'].includes(w.roof))) {
        for (const e of architecturalEdges(fs))
          if (e.kind === 'valley') for (const i of e.faces) rows[i].owner.lines.push(e)
      }
      return rows
    })
    for (const f of paintOrder(all, dir)) {
      const [x, y, z] = f.normal
      if (x * dir[0] + y * dir[1] + z * dir[2] <= 1e-7) continue
      const color =
        f.tag === 'roof' ? (x - y > 0.01 ? '#7690ab' : '#9ab2c8') : x > y ? '#bdccdb' : '#e6ecf3'
      const points = f.p.map(([x, y, z]) => [x, y, dz(z)])
      svg += '<g data-element="' + f.owner.building + '">'
      poly(points, color, color, 0.7, true, f.tag === 'roof' ? 'roof' : x > y ? 'shadow' : 'wall')
      const pts = points.map(P)
      picks.push({ id: f.owner.wing, pts })
      if (!overview && !plan)
        facadePanels(f.owner.b, f.owner.w, f, (p, col) => {
          const points = p.map(([x, y, z]) => P([x, y, dz(z)]))
          if (pen) {
            svg += pen.face({
              points,
              source: col,
              role: col === '#59738c' ? 'metal' : col === '#f1f7fa' ? 'linen' : 'glass',
              edge: 'none',
              attrs: ' data-part="facade"',
            })
            return
          }
          svg +=
            '<polygon data-part="facade" points="' + points.join(' ') + '" fill="' + col + '"/>'
        })
      // Keep focusable mounts out of the parent building's button and
      // any aria-hidden copies produced by the retained SVG decorator.
      if (f.owner.w.mounts) svg += '</g><g>'
      if (!overview || f.owner.w.mounts)
        svg += equipmentSVG(
          f.owner.b,
          f.owner.w,
          f,
          ([x, y, z]) => P([x, y, dz(z)]),
          1,
          (id, pts) => {
            picks.push({ id, pts })
            if (!mounts.has(id)) mounts.set(id, [])
            mounts.get(id).push(pts)
          },
          pen,
        )
      if (f.owner.lines.length) {
        // A later foreground face must be able to hide a distant valley.
        const id = 'valley-' + picks.length
        svg +=
          '<clipPath id="' +
          id +
          '"><polygon points="' +
          pts.join(' ') +
          '"/></clipPath><g clip-path="url(#' +
          id +
          ')">'
        for (const { a, b } of f.owner.lines)
          line(...[a, b].map(([x, y, z]) => [x, y, dz(z)]), '#496480', 1.25)
        svg += '</g>'
      }
      svg += '</g>'
    }
  }
  if (solidIds.size === c.doc.buildings.length) {
    drawShell(c.doc.buildings)
    parts.forEach((p, i) => {
      if (p.kind !== 'tree') seen.add(i)
    })
  }
  parts.forEach((_, i) => paint(i))
  const tx = 70 - minX,
    ty = 62 - minY
  const move = ([x, y]) => [x + tx, y + ty]
  function point(e, xyz) {
    const pos = world(e, xyz)
    pos[2] = dz(pos[2])
    return move(P(pos))
  }
  const w = Math.ceil(maxX - minX + 140),
    h = Math.ceil(maxY - minY + 124)
  const polygons = (e) =>
    e.mount
      ? (mounts.get(e.id) ?? []).map((part) => part.map(move))
      : outlines(e).map((loop) =>
          loop
            .map((q) => world(e, [...q, dz(e.z + e.h) - e.z]))
            .map(P)
            .map(move),
        )
  return {
    w,
    h,
    picks,
    svg: '<g transform="translate(' + tx + ' ' + ty + ')">' + svg + '</g>',
    point,
    polygons,
    polygon: (e) => polygons(e)[0] ?? [],
    faces,
    tx,
    ty,
  }
}
