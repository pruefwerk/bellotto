import { normalize, catalog, escape } from '../engine/model.js'
import { section, component } from './section.js'
import { iso } from './iso.js'
import { frescoSection } from './frescoSection.js'
import { frescoCutaway } from './fresco.js'
export { catalog, building } from '../engine/model.js'

import { resolveDrawing, drawing } from '../styles/drawing.js'
import { tint } from '../styles/tint.js'
export function illustrate(input, options = {}, drawSection = section) {
  const b = normalize(input)
  const cutaway = options.style === 'fresco' && options.view === 'cutaway'
  const opts = {
    view: 'section',
    style: 'siteframe',
    floor: cutaway ? b.floors.at(-1).id : b.floors[0].id,
    furnished: true,
    prefix: 'arch',
    ...options,
  }
  if (
    (!cutaway && !catalog.views.includes(opts.view)) ||
    (!catalog.styles.includes(opts.style) && !resolveDrawing(opts.style)) ||
    typeof opts.furnished !== 'boolean' ||
    typeof opts.prefix !== 'string' ||
    !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(opts.prefix)
  )
    throw Error('Invalid render options')
  if (opts.rooms !== undefined) {
    const floor = b.floors.find((f) => f.id === opts.floor)
    if (opts.view !== 'apartment' || !floor || !Array.isArray(opts.rooms) || !opts.rooms.length)
      throw Error('Invalid apartment selection')
    floor.rooms = floor.rooms.filter((r) => opts.rooms.includes(r.id))
    if (floor.rooms.length !== opts.rooms.length) throw Error('Invalid apartment room')
  }
  const paintedSection = opts.style === 'fresco' && opts.view === 'section'
  const scene = cutaway
    ? frescoCutaway(b, opts)
    : paintedSection
      ? frescoSection(b, opts)
      : opts.view === 'section'
        ? drawSection(b, opts)
        : iso(b, opts)
  return documentSVG(scene, b.name + ' · ' + opts.view, opts, cutaway || paintedSection)
}
export function renderItem(name, options = {}) {
  const opts = { style: 'siteframe', transparent: true, prefix: 'item', ...options }
  if (
    !catalog.furniture.includes(name) ||
    (!catalog.styles.includes(opts.style) && !resolveDrawing(opts.style)) ||
    typeof opts.prefix !== 'string' ||
    !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(opts.prefix)
  )
    throw Error('Invalid component options')
  return documentSVG(component(name), name, opts)
}
function documentSVG([w, h, body], titleText, opts, painted = false) {
  body = body.replace(
    /(\bid="|href="#|url\(#)([a-zA-Z0-9_-]+)/g,
    (_, a, id) => a + opts.prefix + '-' + id,
  )
  const profile = catalog.styles.includes(opts.style) ? null : resolveDrawing(opts.style)
  const pen = !profile || painted ? null : drawing(profile, opts.prefix)
  const bg =
    profile?.palette.paper ??
    { siteframe: '#ffffff', sandstone: '#fffaf3', blueprint: '#0d305b', graphite: '#ffffff' }[
      opts.style
    ]
  if (pen) body = pen.defs + (opts.transparent ? '' : pen.paperGrid) + pen.legacy(body)
  else if (!painted && opts.style !== 'siteframe')
    body = body.replace(
      /((?:fill|stroke|stop-color)=")(#[\da-fA-F]{6}|white)"/g,
      (_, a, c) => a + tint(c === 'white' ? '#ffffff' : c, opts.style) + '"',
    )
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    w +
    '" height="' +
    h +
    '" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '" role="img" font-family="DejaVu Sans,sans-serif"><title>' +
    escape(titleText) +
    '</title>' +
    (opts.transparent ? '' : '<rect width="100%" height="100%" fill="' + bg + '"/>') +
    body +
    '</svg>'
  )
}
