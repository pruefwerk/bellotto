export { createSpatialIndex } from './engine/spatial.js'
import { portfolio } from './engine/portfolio.js'
export function createPortfolio(doc, options) {
  return portfolio(doc, createScene, options)
}
export { readDXF, writeDXF, transformPlan } from './engine/exchange.js'
import { workspace } from './engine/spatial.js'
export function createWorkspace(doc, options) {
  return workspace(doc, createScene, options)
}
import { physicalView } from './renderers/spatialView.js'
import { projectionSlot, projectionCache, layers, withLayers } from './engine/projection.js'
import { compile, check, valid, styles, views, world } from './engine/geometry.js'
import { attachIndex, anchor, removal, apartmentOpener } from './annotations/anchors.js'
import { overlays } from './annotations/overlays.js'
import { drawing, resolveDrawing } from './styles/drawing.js'
import { campus } from './renderers/campus.js'
import { detail } from './renderers/detail.js'
import { illustrate } from './renderers/illustration.js'
import { escape } from './engine/model.js'
export { catalog, building } from './engine/model.js'
export { renderItem } from './renderers/illustration.js'
export { forms, site, block, upgrade, views, styles, roofs } from './engine/geometry.js'
export { createViewer } from './viewer/viewer.js'
export { createRetainedRenderer } from './viewer/retained.js'
export { createInteriorMeshModel, createUnitMeshModel, meshCamera } from './engine/mesh.js'
export { createGeometryPreview } from './viewer/geometryPreview.js'
export { createSiteMeshModel, meshScreenPoint, pickSiteMesh } from './engine/siteMesh.js'
import { sitePreview } from './viewer/sitePreview.js'
export function createSiteGeometryPreview(host, input, settings = {}) {
  return sitePreview(host, input, settings, previewScene)
}

function inside(pts, x, y) {
  let hit = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [a, b] = pts[i],
      [c, d] = pts[j]
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) hit = !hit
  }
  return hit
}
import { unitScene } from './engine/unit.js'
export { unitScene } from './engine/unit.js'
export {
  apartment,
  fixture,
  furnish,
  templates,
  rooms,
  fixtures,
  balconies,
  layouts,
  rails,
} from './engine/apartment.js'
export { inspect, edit, importPlan, interchange } from './renderers/interior.js'
export { junctions, junction, renderEnvelope } from './engine/envelope.js'
export { inspectSolid, roofNetwork } from './engine/boundary.js'
export { booleanSolid, unionSolids, unionWings, valleys } from './engine/solid.js'
export function createScene(input) {
  if (input.version === 3) return unitScene(input)
  const c = compile(input),
    map = attachIndex(c)
  const units = new Map()
  for (const [id, d] of Object.entries(c.doc.interiors ?? {})) {
    check(c.get(id).kind === 'apartment', 'Expected apartment')
    units.set(id, unitScene(d))
  }
  check(c.volumes.length, 'Expected a wing')
  const { project, projectionStats } = siteProjector(c, map)
  function relocate(proposals) {
    const next = structuredClone(c.doc)
    for (const [id, to] of Object.entries(proposals)) {
      check(map.has(id), 'Unknown attachment')
      next.attachments.find((a) => a.id === id).anchor = structuredClone(to)
    }
    return createScene(next)
  }
  function move(id, to) {
    check(map.has(id), 'Unknown attachment')
    const next = structuredClone(c.doc)
    next.attachments.find((a) => a.id === id).anchor = structuredClone(to)
    return createScene(next)
  }
  return Object.freeze({
    project,
    projectionStats,
    openApartment: apartmentOpener(
      () => c,
      (id) => units.get(id),
    ),
    relocate,
    render: (o) => project(o).svg,
    document: () => structuredClone(c.doc),
    resolve: (a) => {
      const { e, position, mode } = anchor(c, a)
      return { id: e.id, position, mode }
    },
    elements: () => [...c.elements.values()].map(({ id, kind, parent }) => ({ id, kind, parent })),
    inspectRemoval: (id) => removal(c, id),
    move,
    attach: (a) => createScene({ ...c.doc, attachments: [...c.doc.attachments, a] }),
  })
}
export function render(input, options = {}) {
  if (
    input.version === 1 &&
    (!options.view ||
      ['section', 'apartment', 'exploded'].includes(options.view) ||
      (options.style === 'fresco' && options.view === 'cutaway')) &&
    (!options.style ||
      ['siteframe', 'graphite', 'blueprint', 'sandstone', 'fresco'].includes(options.style)) &&
    !options.overlays
  )
    return illustrate(input, options)
  return createScene(input).render(options)
}

// Site previews share the already validated building partitions. Public
// createScene still supports every view and its own full editing API.
function previewScene(c, initial) {
  if (initial)
    for (const [id, d] of Object.entries(c.doc.interiors ?? {})) {
      check(c.get(id).kind === 'apartment', 'Expected apartment')
      unitScene(d)
    }
  return siteProjector(c, c.refs)
}
function siteProjector(c, map) {
  // One bounded geometry record per mounted camera. Styles, background,
  // annotation state and the SVG prefix affect only the final paint.
  const geometry = new WeakMap(),
    standalone = {}
  function physical(o, v, owner) {
    const key = JSON.stringify([
      v.id,
      o.view,
      o.floor,
      o.rotation,
      o.cut,
      o.spread,
      o.walls,
      o.cores,
      o.dimensions,
      o.hiddenSurfaces,
      o.furnished,
    ])
    const current = geometry.get(owner)
    if (current?.key === key) return current.scene
    const scene = physicalView(c, o, v)
    geometry.set(owner, { key, scene })
    return scene
  }
  function project(options = {}) {
    const o = { view: 'site', style: 'siteframe', prefix: 'arch', zoom: 1, ...options }
    const profile = o.style === 'siteframe' ? undefined : resolveDrawing(o.style)
    if (profile) o.style = profile
    check(
      views.includes(o.view) && (profile || styles.includes(o.style)) && valid(o.prefix),
      'Invalid view, style or prefix',
    )
    check(['full', 'overview', 'auto'].includes(o.detail ?? 'auto'), 'Invalid detail')
    check(['always', 'hide', 'summarize'].includes(o.visibility ?? 'always'), 'Invalid visibility')
    return retained.project(o)
  }
  const retained = projectionCache(
    (o) => [
      o.view,
      o.style,
      o.prefix,
      Boolean(o.transparent),
      o.wing,
      o.floor,
      o.rooms,
      o.rotation,
      o.cut,
      o.spread,
      o.walls,
      o.dimensions,
      o.cores,
      o.physical,
      o.hiddenSurfaces,
      o.furnished !== false,
      o.detail ?? 'auto',
      Boolean(o.solid),
      // Campus LOD changes only when crossing this threshold.
      c.volumes.length > 60 && (o.detail ?? 'auto') === 'auto' && o.zoom < 1.5,
    ],
    (o) => {
      const v = c.get(o.wing ?? c.volumes[0].id)
      const usePhysical =
        o.physical ??
        Boolean(
          v.links?.length ||
          v.a?.cores ||
          v.a?.basements ||
          v.a?.footprint ||
          v.model?.floors.some((f) => f.height || f.plate || f.voids?.length),
        )
      const exterior =
        ['site', 'plan', 'elevation'].includes(o.view) ||
        (o.view === 'site-exploded' && (!usePhysical || (c.volumes.length > 1 && !o.wing)))
      const pen = drawing(typeof o.style === 'object' ? o.style : null, 'arch')
      const owner = o[projectionSlot] ?? standalone
      if (exterior || !usePhysical) geometry.delete(owner)
      const scene = exterior
        ? campus(c, o, pen)
        : usePhysical
          ? physical(o, v, owner)
          : detail(c, o)
      const markup = scene.paint ? scene.paint(pen) : scene.svg
      const { w, h } = scene
      const bg = pen?.paper ?? '#ffffff'
      const artwork =
        pen && !scene.painted
          ? pen.defs +
            (o.transparent ? '' : pen.paperGrid) +
            (exterior || usePhysical ? markup : pen.legacy(markup))
          : markup
      const body = artwork.replace(
        /(\bid="|href="#|url\(#)([a-zA-Z0-9_-]+)/g,
        (_, k, id) => k + o.prefix + '-' + id,
      )
      const head =
        '<svg xmlns="http://www.w3.org/2000/svg" width="' +
        w +
        '" height="' +
        h +
        '" viewBox="0 0 ' +
        w +
        ' ' +
        h +
        '" role="group" aria-label="' +
        escape(c.doc.name) +
        '"><title>' +
        escape(c.doc.name) +
        '</title>'
      const base =
        (o.transparent ? '' : '<rect width="100%" height="100%" fill="' + bg + '"/>') + body
      const point = (a) => {
        const { e, q } = anchor(c, a)
        return scene.point(e, q)
      }
      const polygon = (id) => scene.polygon(c.get(id))
      const polygons = (id) => scene.polygons?.(c.get(id)) ?? [polygon(id)]
      return (presentation) => {
        const layer = overlays(c, map, scene, presentation)
        function hit(x, y) {
          for (const m of [...layer.hits].reverse())
            if (
              m.box
                ? x >= m.box[0] && y >= m.box[1] && x <= m.box[2] && y <= m.box[3]
                : Math.hypot(m.x - x, m.y - y) <= m.radius
            )
              return { attachments: [...m.ids] }
          if (scene.picks) {
            for (let i = scene.picks.length - 1; i >= 0; i--) {
              const f = scene.picks[i]
              if (
                inside(f.pts, x - scene.tx, y - scene.ty) &&
                !f.holes?.some((h) => inside(h, x - scene.tx, y - scene.ty))
              )
                return { element: f.id }
            }
            return inside(scene.polygon(c.base), x, y) ? { element: c.base.id } : null
          }
          for (const e of [...c.elements.values()].reverse()) {
            if (!['room', 'stairs', 'wing', 'building', 'site'].includes(e.kind)) continue
            if (inside(scene.polygon(e), x, y)) return { element: e.id }
          }
          return null
        }
        return withLayers(
          {
            w,
            h,
            visibilityStats: scene.visibilityStats,
            point,
            polygon,
            polygons,
            floorFrame: scene.floorFrame,
            hit,
            clusters: structuredClone(layer.hits),
          },
          layers(head, base, layer),
        )
      }
    },
  )
  return { project, projectionStats: retained.stats, render: (o) => project(o).svg }
}

export { arcPoints, snapPoint, moveCorner } from './engine/author.js'
export { createMeshRenderer } from './renderers/meshRenderer.js'
export { migrateDocument } from './engine/migrate.js'
export { tracePlan, calibratePlan } from './engine/scan.js'
export { circleProfile, profileGeometry, wallSurface, regionGeometry } from './engine/regions.js'
export { extrudeRegion, revolutionSurface, revolveSolid, evaluateSolid } from './engine/solids14.js'
export { visibleFragments } from './engine/visibility14.js'
export { rectifyPlan } from './engine/scan.js'
export { profileContains } from './engine/regions.js'
export { createMarkerChannel } from './annotations/markerChannel.js'
export { defineStyle, styleInfo } from './styles/drawing.js'

import { BellottoError, checkDocument, parseInput } from './engine/input.js'
export { BellottoError, parseInput, inputLimits } from './engine/input.js'
export function parseDocument(text, limits) {
  const doc = checkDocument(parseInput(text, limits))
  try {
    createScene(doc)
  } catch (cause) {
    throw new BellottoError('INVALID_DOCUMENT', cause.message, { cause })
  }
  return doc
}
