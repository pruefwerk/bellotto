# Architectural tours

The optional tour entry compiles a Bellotto model to a plan in Node or the browser. The browser viewer uses WebGL 2 and falls back to an interactive SVG floor or site plan. The default SVG entry, camera conventions for geometry previews and existing triangle formats are unchanged.

## Try it locally

Run `npm ci --ignore-scripts` and `npm run build` in the repository with Node 24. Open `dist/tour.html` directly, including offline. Choose Juniper House, Birch House or the generated studio. The source of the planted courtyard and the framed prints is `examples/tourHouse.mjs`. The app in `apps/tour/index.html` supplies examples and controls. The renderer and procedural materials ship separately in the opt-in module.

## Mount a generated apartment

Use a container with a nonzero height, for example `<main id="tour" style="height:80vh"></main>`. Use your project's ESM bundler or import map to resolve the package names.

```js
import { apartment } from '@pruefwerk/bellotto'
import { compileTour, createTourViewer } from '@pruefwerk/bellotto/tour'

const model = apartment('family')
const plan = compileTour(model)
const viewer = createTourViewer(document.querySelector('#tour'), plan)
const first = plan.stops.find(s => s.roomKind === 'living' && s.available)
if (first) await viewer.goTo(first.id)
viewer.setLighting('dusk')
// On unmount call viewer.destroy()
```

You can also mount a document or a scene directly. Only the viewer needs a DOM. Each instance has its own camera, listeners, cache and canvas.

## Explore

Drag to look or orbit. Focus the canvas to zoom with a wheel, use two fingers to pinch or use the zoom buttons. Select a room by name or on the plan. The locator follows the active level, position and heading. Choose Walk to use W A S D and the two step buttons. Arrow keys look around. Page Up and Page Down step through rooms, P toggles the plan, Home restores framing and Escape closes details or returns. Shortcuts belong to the viewer and leave native pickers alone.

A guided visit follows an obstacle-checked path when one is available on the current floor. Otherwise a direct visit changes the view with a short fade. Changing storeys or apartments is always an explicit transfer. The viewer does not establish staircase accessibility. Reduced motion skips transitions. A sparse unit stays sparse. Sites without linked interiors offer exterior views only.

## Use an existing site

```js
import { createScene, createMarkerChannel } from '@pruefwerk/bellotto'
import { compileTour, createTourViewer } from '@pruefwerk/bellotto/tour'

const scene = createScene(siteDocument)
const markerChannel = createMarkerChannel(scene)
const apartment = Object.keys(siteDocument.interiors)[0]
const plan = compileTour(scene, { apartment })
const viewer = createTourViewer(host, plan, { markerChannel })

// The host maps events onto existing attachment IDs.
const attachment = siteDocument.attachments[0].id
markerChannel.patchMarkers([{ attachment, text: 'Service due', fill: '#994722' }])
viewer.setMode('plan')
// On unmount call viewer.destroy(). The owner of a shared channel calls
// markerChannel.destroy() after all consumers have been unmounted.
```

This example assumes a linked apartment and a presented attachment. Units opened with `scene.openApartment(address)` carry inherited aliases even if the same local ID exists. Use `{ inherit: false }` for editable local data. Keep the channel tied to the same site registry. Create a new channel and viewer for a different registry. For the built-in Birch example, try `L1`, `K1` or `B1`. The rendering layer has no device, transport or event server. The channel retains presentation fields only. An icon path applies to icon overlays. A bare attachment gets a badge when a channel is supplied. The highest-priority visible presentation is used when several overlays share a location.

## Plan data and options

- `compileTour(input, options)` accepts a validated building, site, unit or scene. Plans are serializable, versioned data in world metres, with positive Z up. Stops carry model addresses. Use the returned IDs verbatim. Site addresses include the apartment prefix, standalone units use local addresses. Floor identity and linked placement come from the source. Never feed projected SVG pixels or reapply a building rotation.
- `options.apartment` selects a placed apartment. `presentation: true` enables inferred windows on unspecified edges, cladding and paving details. Explicit facade openings govern the exterior. Otherwise unit apertures within 9 cm of that wall apply. Interior openings always follow the unit. Check `getState().diagnostics` for alignment conflicts.
- `bodyRadius`, `eyeHeight`, `headroom` and `near` default to 0.22, 1.5, 1.85 and 0.05 metres. Provide optional `overrides` keyed by room stop ID with world-space `eye`, `target` and optional vertical `fov` in degrees. Unknown rooms or unusable eyes throw. Keep a compiled plan intact. The viewer recompiles on ingestion and rejects inconsistent data.
- `quality` accepts `auto`, `high` and `low`. The automatic tier switches by projected size, with a higher threshold for promotion. Visiting forces high unless explicitly limited. Pixel cost is capped at 2.2 million and DPR 2. `lighting` accepts `day`, `dusk` or `night`. Set `webgl: false` for the SVG plan or `reducedMotion: true` to skip travel.
- `annotations` is a list of objects with `element`, `title`, optional `text` and optional `photo: { src, alt }`. Use a qualified item, room, building or site feature ID. The host supplies and licenses the photo. Its URL is used when opening details. Use a local URL or data URL for offline use. The details list remains available for occluded labels. No photographs are bundled.

## Integrate your own controls

Set `controls: false` to supply a sidebar. Use `plan.scopes`, `plan.stops`, `plan.transitions` and the viewer state to list locations. Unavailable rooms carry a reason. Their stop opens a plan. The transition records describe individual portals. The viewer checks the entire route from the current eye before departure. A portal being clear does not guarantee a walk between every pair of points.

| Command | Behavior |
| --- | --- |
| `await viewer.goTo(stop.id)` | Resolves true on arrival. Retarget, cancel or destroy resolves an interrupted trip with false. Unknown stops throw. |
| `viewer.setMode(mode)` | Choose overview, plan, visit or walk from supported modes. Select an apartment before walking. |
| `viewer.setLighting(value)` | Change light without changing location. |
| `viewer.move(forward, right)` | Move in metres relative to the camera in Walk mode. Swept clearance prevents crossing walls and voids. |
| `viewer.pick(x, y)` | Return the nearest opaque surface, world point and owner in the active 3D view. X and Y are CSS pixels from the viewport’s top left. |
| `viewer.select(element)` | Select a listed object, annotation or active-scope room by address. |
| `viewer.previous()`, `next()`, `reset()`, `back()` | Step through available rooms, restore framing or go back one view. |
| `viewer.getState()` | Read a snapshot including pose, selection, markers, revision, backend, fallback reason, diagnostics and resource counters. |
| `viewer.subscribe(fn)` | Receive events for departures, arrivals, room changes, selection, cancellation, markers, lighting, modes, replacement and fallback. Call the returned function to unsubscribe. |
| `viewer.replace(model, { expectedRevision: 0 })` | Validate a new scene, advance revision and re-enter the selected stop if it still exists. Mismatched expectations and non-increasing revisions throw before replacement. A supplied plan must already carry a newer revision. |
| `viewer.destroy()` | Stop updates and release the viewer, listeners, subscription and tracked GL resources. |

The default revision is zero. Keep the document, override metadata and stop list together when persisting a plan. On an edit, compile the changed model again or pass the model to `replace`. Marker updates retain the current pose and do not upload architecture. A geometry edit can reuse unchanged fixture geometry, but the active floor still gets one new combined buffer. The per-viewer cache is limited to 512 records and roughly 48 MiB of estimated storage. WebGL allocation figures exclude browser and driver overhead.

## Limits

Geometry uses procedural meshes and materials without external assets. Glazing is sorted per part, shadows use a single directional map and contact fields, and lamps use approximate falloff. The solver is conservative for tight angles and caps its visibility graph at 600 nodes. Oversized input can fail validation. A detected rendering budget problem can lower detail or show the SVG plan. Check diagnostics before interpreting an inferred facade or a direct visit as a model fact. The original Bellotto license applies.
