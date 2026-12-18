import { markerInk } from '../styles/drawing.js'
import { occluded } from '../engine/visibility.js'
import { escape } from '../engine/model.js'
import { check, color, valid, label } from '../engine/geometry.js'
export const kinds = [
  'marker',
  'badge',
  'icon',
  'label',
  'highlight',
  'region',
  'heatmap',
  'connection',
  'path',
  'callout',
  'boundary',
  'dimension',
]
const pointText = (x, y, t, fill = '#183652', size = 13) =>
  '<text x="' +
  x +
  '" y="' +
  y +
  '" font-size="' +
  size +
  '" font-weight="600" text-anchor="middle" fill="' +
  fill +
  '">' +
  escape(t) +
  '</text>'
export function overlays(c, map, scene, o) {
  const avoid = o.collision === 'avoid'
  check(avoid || o.collision === undefined || o.collision === 'fixed', 'Invalid collision mode')
  const marks = [],
    hits = [],
    captionBoxes = []
  const regionItems = [],
    lineItems = [],
    pinItems = [],
    occurrences = new Map()
  const add = (list, key, svg) => {
    if (svg) list.push(Object.freeze({ key, svg }))
  }
  const location = (id) => {
    const ref = map.get(id)
    check(ref, 'Unknown attachment ' + id)
    let xy = scene.point(ref.e, ref.q)
    if (xy && o.visibility && o.visibility !== 'always' && occluded(scene, ref, xy, o.view)) {
      if (o.visibility === 'hide') return null
      const roof = ref.e.v ?? (ref.e.kind === 'wing' ? ref.e : null)
      if (roof) xy = scene.point(roof, [roof.w / 2, roof.d / 2, roof.h])
    }
    return xy ? { ref, xy } : null
  }
  for (const [index, item] of (o.overlays ?? c.doc.overlays).entries()) {
    let regions = '',
      lines = ''
    const { type, fill = '#2359d1', text = '', priority = 0 } = item
    check(
      kinds.includes(type) &&
        color(fill) &&
        Number.isFinite(priority) &&
        (text === '' || label(text)),
      'Invalid overlay',
    )
    if (['highlight', 'region', 'heatmap', 'boundary'].includes(type)) {
      const e = c.get(item.element),
        parts = scene.polygons?.(e) ?? [scene.polygon(e)]
      const n = item.value
      if (type === 'heatmap') check(Number.isFinite(n) && n >= 0 && n <= 1, 'Invalid heat level')
      const paint =
        type === 'heatmap'
          ? 'rgb(' + Math.round(245 * n) + ',91,' + Math.round(245 * (1 - n)) + ')'
          : fill
      // Holes and disjoint components share a single even-odd fill.
      if (
        parts.length > 1 &&
        (e.slab?.cuts.length || e.floor?.slab || e.rings || e.data?.holes?.length) &&
        !item.hidden
      ) {
        const path = parts
          .filter((p) => p.length >= 3)
          .map((p) => 'M' + p.join(' ') + 'Z')
          .join('')
        if (path)
          regions +=
            '<path data-element="' +
            e.id +
            '" d="' +
            path +
            '" fill-rule="evenodd" fill="' +
            (type === 'boundary' ? 'none' : paint) +
            '" fill-opacity="' +
            (type === 'highlight' ? 0.22 : 0.48) +
            '" stroke="' +
            paint +
            '" stroke-width="2"/>'
      } else
        for (const points of parts)
          if (points.length >= 3 && !item.hidden)
            regions +=
              '<polygon data-element="' +
              e.id +
              '" points="' +
              points.join(' ') +
              '" fill="' +
              (type === 'boundary' ? 'none' : paint) +
              '" fill-opacity="' +
              (type === 'highlight' ? 0.22 : 0.48) +
              '" stroke="' +
              paint +
              '" stroke-width="2"/>'
    } else if (['connection', 'path', 'dimension'].includes(type)) {
      const ids = item.via ?? [item.from, item.to]
      check(Array.isArray(ids) && ids.length >= 2, 'Invalid path')
      const pts = ids.map(location)
      if (item.hidden || pts.includes(null)) continue
      const start = pts[0],
        end = pts.at(-1)
      lines +=
        '<polyline points="' +
        pts.map((p) => p.xy.join(',')).join(' ') +
        '" fill="none" stroke="' +
        fill +
        '" stroke-width="2.6" ' +
        (item.dashed ? 'stroke-dasharray="6 5"' : '') +
        '/>'
      if (type === 'dimension' || text) {
        const dist = Math.hypot(...start.ref.position.map((x, i) => x - end.ref.position[i]))
        const x = (start.xy[0] + end.xy[0]) / 2,
          y = (start.xy[1] + end.xy[1]) / 2 - 6,
          t = text || dist.toFixed(2) + ' m'
        lines += pointText(x, y, t, fill)
        if (avoid) captionBoxes.push([x - 6 * t.length - 3, y - 14, x + 6 * t.length + 3, y + 6])
      }
    } else {
      const p = location(item.attachment)
      if (type === 'icon')
        check(
          typeof item.path === 'string' && /^[MLHVCSQTAZmlhvcsqtaz0-9., +\-]+$/.test(item.path),
          'Expected SVG path data',
        )
      if (p && !item.hidden) marks.push({ ...p, item, priority, fill, index })
    }
    add(regionItems, 'region:' + index, regions)
    add(lineItems, 'line:' + index, lines)
  }
  let mode = o.aggregate ?? 'proximity'
  check(
    ['individual', 'container', 'category', 'priority', 'proximity', 'space', 'semantic'].includes(
      mode,
    ),
    'Invalid aggregation',
  )
  const zoom = o.zoom ?? 1
  check(Number.isFinite(zoom) && zoom > 0, 'Invalid zoom')
  const clusters = [],
    byKey = new Map(),
    cells = new Map()
  const radius = (mode === 'space' ? 44 : 32) / zoom
  for (const mark of marks.sort((a, b) => b.priority - a.priority)) {
    const {
      ref: { e, a },
      xy: [x, y],
    } = mark
    let key = null,
      cluster
    if (mode === 'container') key = e.id
    if (mode === 'category') key = e.id + '#' + (mark.item.category ?? '')
    if (mode === 'semantic')
      key = zoom < 1 ? (e.owner?.id ?? e.id) : zoom < 2 ? (e.floor?.id ?? e.id) : null
    const ix = Math.floor(x / radius),
      iy = Math.floor(y / radius)
    if (key !== null) cluster = byKey.get(key)
    else if (mode !== 'individual') {
      for (let i = ix - 1; i <= ix + 1 && !cluster; i++)
        for (let j = iy - 1; j <= iy + 1 && !cluster; j++)
          cluster = cells.get(i + ',' + j)?.find((g) => Math.hypot(x - g.x, y - g.y) < radius)
    }
    if (!cluster) {
      cluster = { x, y, items: [] }
      clusters.push(cluster)
      if (key !== null) byKey.set(key, cluster)
      if (mode !== 'individual') {
        const cell = ix + ',' + iy
        if (!cells.has(cell)) cells.set(cell, [])
        cells.get(cell).push(cluster)
      }
    }
    cluster.items.push(mark)
  }
  // Reserve icon positions first, then place text using actual rectangles.
  // Spatial hash keeps collision queries local even on large sites.
  const needsLabelLayout =
    avoid ||
    clusters.some(
      ({ items }) => items.length === 1 && ['label', 'callout'].includes(items[0].item.type),
    )
  const occupied = new Map(),
    cellSize = 64
  const cellsFor = (box) => {
    const keys = []
    for (let i = Math.floor(box[0] / cellSize); i <= Math.floor(box[2] / cellSize); i++)
      for (let j = Math.floor(box[1] / cellSize); j <= Math.floor(box[3] / cellSize); j++)
        keys.push(i + ',' + j)
    return keys
  }
  const overlap = (a, b) => a[0] < b[2] + 3 && a[2] + 3 > b[0] && a[1] < b[3] + 3 && a[3] + 3 > b[1]
  const reserve = (box) => {
    if (!needsLabelLayout) return
    for (const key of cellsFor([box[0] - 3, box[1] - 3, box[2] + 3, box[3] + 3])) {
      if (!occupied.has(key)) occupied.set(key, [])
      occupied.get(key).push(box)
    }
  }
  const collides = (box) =>
    cellsFor(box).some((key) => occupied.get(key)?.some((other) => overlap(box, other)))
  const scale = Math.max(0.35, Math.min(3, 1 / zoom))
  const markerBox = (x, y) => [x - 16 * scale, y - 16 * scale, x + 16 * scale, y + 16 * scale]
  for (const label of scene.roomLabels ?? []) if (label.box) reserve(label.box)
  for (const box of captionBoxes) reserve(box)
  if (avoid) {
    // Retain original model anchors. Place each symbol at the nearest
    // available grid location, in descending priority order. Never silently
    // drop individual objects when a bounded viewport is saturated.
    const step = 42 * scale + 4,
      pad = 21 * scale
    const box = (x, y) => [x - pad, y - pad, x + pad, y + pad]
    for (const c of clusters) {
      const { x, y } = c
      let best = Infinity,
        at
      for (let ring = 0; ring <= 10; ring++) {
        if (best < ((ring - 1) * step) ** 2 && ring > 1) break
        for (let i = -ring; i <= ring; i++)
          for (let j = -ring; j <= ring; j++) {
            if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue
            const u = Math.max(pad, Math.min(scene.w - pad, x + i * step)),
              v = Math.max(pad, Math.min(scene.h - pad, y + j * step))
            const d = (x - u) ** 2 + (y - v) ** 2
            if (d >= best || u + pad > scene.w || v + pad > scene.h || collides(box(u, v))) continue
            best = d
            at = [u, v]
          }
      }
      if (!at) c.collision = true
      else if (best > 0) {
        c.anchor = [x, y]
        ;[c.x, c.y] = at
      }
      reserve(box(c.x, c.y))
    }
  } else for (const { x, y } of clusters) reserve(markerBox(x, y))
  for (const { x, y, items, anchor, collision } of clusters) {
    let pins = ''
    const { item, fill } = items[0],
      ids = items.map((p) => p.ref.a.id),
      total = ids.length
    const foreground = markerInk(fill)
    const title = items.map((m) => m.item.text || m.ref.a.object).join(', ')
    const highlighted = ids.includes(o.selected),
      s = scale
    pins +=
      '<g role="button" tabindex="0" aria-label="' +
      escape(title) +
      '" data-attachments="' +
      ids.join(' ') +
      '" transform="translate(' +
      x +
      ' ' +
      y +
      ') scale(' +
      s +
      ')"><title>' +
      escape(title) +
      '</title>'
    if (anchor)
      pins +=
        '<path d="M' +
        (anchor[0] - x) / s +
        ' ' +
        (anchor[1] - y) / s +
        'L0 0" fill="none" stroke="' +
        fill +
        '" stroke-width="1.25" pointer-events="none"/>'
    if (highlighted) pins += '<circle r="19" fill="none" stroke="#f49722" stroke-width="3"/>'
    const t = item.text || items[0].ref.a.object
    let box,
      placed = false
    if (total === 1 && ['label', 'callout'].includes(item.type)) {
      const chars = Array.from(t),
        visible = chars.length > 20 ? chars.slice(0, 19).join('') + '…' : t
      const length = avoid
          ? Math.min(
              260,
              Math.ceil(
                Array.from(visible).reduce((n, c) => n + (/[MW@%]|[^ -~]/.test(c) ? 14 : 9), 16),
              ),
            )
          : Math.min(180, t.length * 8 + 16),
        initial = item.type === 'callout' ? -31 : 0
      let dx = 0,
        dy = initial
      search: for (const side of [0, 1, -1, 2, -2])
        for (let n = 0; n < 41; n++) {
          const a = Math.min(
            Math.max(side * (length + 6), length / 2 - x / s),
            (scene.w - x) / s - length / 2,
          )
          const b = initial + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 31
          const cx = x + a * s,
            cy = y + b * s,
            rect = [cx - (length * s) / 2, cy - 13 * s, cx + (length * s) / 2, cy + 13 * s]
          if (
            rect[0] < 0 ||
            rect[2] > scene.w ||
            rect[1] < 0 ||
            rect[3] > scene.h ||
            collides(rect)
          )
            continue
          dx = a
          dy = b
          box = rect
          placed = true
          break search
        }
      if (placed) {
        reserve(box)
        pins +=
          '<path d="M0 0L' +
          dx +
          ' ' +
          dy +
          '" stroke="' +
          fill +
          '"/><rect x="' +
          (dx - length / 2) +
          '" y="' +
          (dy - 13) +
          '" width="' +
          length +
          '" height="26" rx="6" fill="' +
          fill +
          '"/>' +
          pointText(dx, dy + 4, visible, foreground)
      }
    }
    if (!placed) {
      // When no bounded label position is available, retain a selectable marker.
      // Individual coincident markers may still overlap; aggregation remains available.
      pins += '<circle r="14" fill="' + fill + '" stroke="' + foreground + '" stroke-width="2"/>'
      if (total === 1 && item.type === 'icon')
        pins +=
          '<path d="' +
          item.path +
          '" transform="translate(-9 -9) scale(.75)" fill="none" stroke="' +
          foreground +
          '" stroke-width="2"/>'
      else
        pins += pointText(
          0,
          4,
          total > 1
            ? total > 99
              ? '99+'
              : total
            : item.type === 'badge'
              ? Array.from(t).slice(0, 3).join('')
              : '•',
          foreground,
          total > 1 ? 12 : 15,
        )
      reserve(markerBox(x, y))
    }
    pins += '</g>'
    const identity = 'pin:' + JSON.stringify([...ids].sort()),
      occurrence = occurrences.get(identity) ?? 0
    occurrences.set(identity, occurrence + 1)
    add(pinItems, identity + ':' + occurrence, pins)
    hits.push({
      x,
      y,
      radius: 16 * s,
      ids,
      ...(anchor ? { anchor } : {}),
      ...(collision ? { collision: true } : {}),
      ...(box ? { box } : {}),
      ...(placed || !['label', 'callout'].includes(item.type) || total > 1
        ? {}
        : { labelOmitted: true }),
    })
  }
  const items = Object.freeze([...regionItems, ...lineItems, ...pinItems])
  return {
    get svg() {
      return items.map((item) => item.svg).join('')
    },
    hits,
    items,
  }
}
