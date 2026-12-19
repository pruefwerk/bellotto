# Bellotto developer guide

## Models and identity

Use building v1 for illustrated sections, site v2 for campuses and apartment v3 for interiors. A v3 interior is a separate document family. Use migrateDocument for legacy inputs and retain original JSON. The schema describes structural constraints. The runtime performs additional geometry and reference checks. Coordinates use metres and public rotations use degrees unless a specific API states otherwise.

Use block and site for generated buildings, apartment and unitScene for interiors, and createScene for either. A wing holds a model with floors. Link rooms using their apartment key and supply an interiors entry indexed by the full apartment path. The included spatial.json example has three furnished apartments. Inspect scene.elements() for addressable hosts. Persist business IDs separately from geometry paths. Resolve spatial handles after edits. Keep explicit apartment identities stable when transferring a unit.

## Rendering

Use scene.render for a string, scene.project for dimensions, drawing layers and picking, or createViewer to mount into a dedicated DOM element. Give simultaneous inline drawings distinct prefixes. Use exportSVG on a mounted viewer for its current presentation. Save the original JSON for editable models. View names depend on the document family. Use site, elevation or exploded for building views and floor, isometric, cutaway or section for an interior.

## Architectural tours

Choose Tours in the guide header to try the standalone demo. Import the tour entry separately to add a WebGL 2 viewer to your project. You can compile the plan in Node.js or in the browser. The browser viewer needs a host element with a nonzero height and displays an interactive SVG plan when WebGL 2 is unavailable.

```js
import { apartment } from '@pruefwerk/bellotto'
import { compileTour, createTourViewer } from '@pruefwerk/bellotto/tour'

const plan = compileTour(apartment('family'))
const viewer = createTourViewer(document.getElementById('tour'), plan)
const living = plan.stops.find(s => s.roomKind === 'living' && s.available)
if (living) await viewer.goTo(living.id)
```

Pass a site with linked apartments to visit its interiors. A site with no linked apartments offers exterior views. Use viewer.getState() to inspect the active mode and stop. Call viewer.destroy() on unmount.

## Live annotations

The following browser function accepts the parsed site from examples/spatial.json. It mounts two views, shares status changes and returns a cleanup function. Both hosts must be connected DOM elements. The host owns transport, authentication, timestamps, ordering and any event history.

```js
import {createScene, createMarkerChannel} from '@pruefwerk/bellotto'
import {createViewer} from '@pruefwerk/bellotto/viewer'

export function mount(siteModel, houseHost, unitHost) {
  const site = createScene(siteModel)
  const key = 'birch/w0/floor/f0/apartment/a'
  const unit = site.openApartment(key)
  const channel = createMarkerChannel(site)
  const shared = {markerChannel: channel, aggregate: 'individual'}
  const house = createViewer(houseHost, site, {...shared, prefix:'house', view:'site'})
  const flat = createViewer(unitHost, unit, {...shared, prefix:'flat', view:'isometric'})
  return {
    assign(name) {
      channel.patchMarkers([{attachment:'L1', text:name, fill:'#284981'}])
    },
    destroy() {
      flat.destroy()
      house.destroy()
      channel.destroy()
    }
  }
}
```

The example badge can show a work order, occupancy change or measurement. Map domain events into short display values. Use the site attachment ID when publishing. Open apartments preserve local aliases and siteAttachmentId. Use openApartment(key, {inherit:false}) for the stored local-only document. A channel persists the latest display state within one runtime. It does not discover new devices. Rebuild bindings after structural changes. Unsubscribe custom listeners when disposing their owners.

## Styles

Read `styles` for the built-in names. Siteframe remains the default preset identifier. Select a built-in using viewer.update({style:'ink'}). Import indigo or orchard from the styles entry point as objects. For a custom palette use defineStyle({name:'autumn',base:'watercolor',palette:{roof:'#914832'}}). Atelier exports JSON that can be validated with defineStyle(parseInput(text)). SVG styles belong to the SVG backend. The optional CPU and WebGL previews use physical materials. Annotation colors are application-controlled.

### Fresco section

Open `dist/gallery.html#fresco-section` after building to see the illustrated section. The gallery and the library use the same roof tiles, solar panels, room labels, furniture, and mechanical equipment.

```js
import { building, render } from '@pruefwerk/bellotto'

const svg = render(building('residential', 3), { view: 'section', style: 'fresco' })
```

For a site, pass `view: 'section'`, `style: 'fresco'`, and the wing ID to `scene.render()` or `scene.project()`. The illustrated section supports pitched, gabled, flat, and terrace roofs with equal room widths. Physical sections retain the model geometry and use the Fresco palette.

### Fresco cutaway

Use `render` with a version 1 building to draw the lifted roof, furnished rooms, and facade. Open `dist/gallery.html#fresco` after building to edit this example.

```js
import { building, render } from '@pruefwerk/bellotto'

const house = building('residential', 3)
house.roof = 'gabled'
const svg = render(house, { view: 'cutaway', style: 'fresco' })
```

The cut defaults to the top floor. Pass `floor: 'f1'` to show the second floor and the facade below it. Use `furnished: false` for empty rooms or `transparent: true` to omit the paper. The illustration uses a fixed facade and equal room widths. It shows solar panels when present. Use Section to inspect mechanical equipment.

For a version 2 site, select the wing you want to illustrate. Pass the same options to `scene.project()` or `createViewer()` for picking and annotations.

```js
import { block, createScene, site } from '@pruefwerk/bellotto'

const model = site([block('villa', 'rectangle', { roof: 'gabled', floors: 3 })])
const scene = createScene(model)
const svg = scene.render({ style: 'fresco', view: 'cutaway', wing: 'villa/w0' })
```

The illustrated cutaway supports standard wings with a gabled, pitched, flat, or terrace roof. It shows annotations for the exposed floor, roof, and solar panels. The site overview, linked apartments, physical views, and other roof profiles keep their usual geometry with the Fresco palette and textures.

## Input and errors

parseInput(text, limits) decodes general JSON. parseDocument additionally checks version and scene construction. BellottoError.code is INVALID_JSON, UNSUPPORTED_VERSION, INVALID_DOCUMENT, INVALID_LIMIT or INPUT_LIMIT. Direct low-level methods can still throw ordinary errors. Check errors before replacing an active model. The CLI uses bounded reads for files and stdin. The worker keeps the last successful scene after a failed request and returns an error string and optional code.

Defaults are 8 MiB UTF-8, depth 64 including the root, 250,000 values, 50,000 entries per array and 65,536 UTF-16 code units per string or property name. Optional limits can lower each ceiling. Size is checked before JSON decoding, structural limits after decoding. Object arguments to createScene are trusted. Budget checks do not bound geometric complexity. Limit imported data at the host, use a dedicated worker with a deadline, and terminate workers when disposing a view. For a module worker bundle the worker export and post {id, document, options}. Reuse the current scene with {id, options}. Send {id, reset:true} to clear it.

## Editing and interchange

Use createWorkspace for validated transactions, undo, redo and apartment transfer. Inspect reports before relying on a move. In Studio use Plan to edit a fixture, opening or corner. Select the handle and use arrow keys to move by the current grid. Shift multiplies the step by five. Enter applies coordinates and Escape restores them. Use readDXF and writeDXF for supported plan outlines. DXF or traced input cannot preserve every semantic link. Authoritative documents remain JSON.

## Performance and compatibility

Keep a scene and its viewer alive between marker patches. Batch related changes, coalesce bursts in the host and use overview detail for larger sites. Use distinct prefixes for SVGs sharing a DOM. Use a disposable worker for expensive solids. Benchmark retained updates separately from cold construction. Small local measurements do not predict production throughput.

Treat solids, the sketch tracer, curved surface tessellation, visibility resolution and acceleration as experimental. Geometry requires valid profiles and supported operations. Complex overlaps, non-manifold solids and translucent cyclic ordering can yield approximation artifacts or refusal. Confirm inferred dimensions before adopting a sketch. Bellotto is an illustration library and provides no construction certification.

## Deployment and licensing

Bellotto IBSA 1.1 is source-available. An internal technician dashboard may bundle the viewer for employees and authorized providers. In a paid property service, the server may open an apartment and send its rendered SVG to a customer. Independent browser code may display, annotate and update the drawing with device events.

A customer-facing bundle that imports Bellotto, including its viewer, worker or custom element, needs a separate written commercial agreement. The same applies to a hosted visualization tool or general rendering API, even when Bellotto stays on the server. The examples demonstrate integration techniques for private use.

You can distribute, modify and sell lawfully generated drawings, including editable SVGs with embedded patterns and symbols, without an IBSA attribution requirement. The drawing permission excludes extraction of reusable library assets and delivery of Bellotto code. See Sections 2–5, 12 and 23 of the bundled license for the full terms and contact route.

## Integrations

For a framework-neutral web component call registerArchitecture('bellotto-drawing') from the element subpath. Set its model and options properties. The select event carries attachment IDs. The source includes examples/frameworks for React, Vue and a custom element, plus examples/sveltekit for SSR and hydration. To run either example as provided, run npm run package:check from the Bellotto checkout and copy the archive from dist/pkg into the example directory as bellotto.tgz before installing there. Mount the viewer after the host exists and dispose it on unmount.
