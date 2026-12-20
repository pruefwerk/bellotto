# Bellotto

I wanted to be able to point at a room in a drawing and say, “That’s where the temperature reading came from.”

Bellotto is the JavaScript library I built to draw buildings, sites and furnished apartments from data. It produces SVG drawings, and there’s a WebGL viewer for walking through the rooms.

![Cutaway of a three-storey house with a lifted tiled roof, solar panels and a furnished top floor. The inverter reads 3.2 kW and the thermostat reads 21.4 °C.](docs/images/fresco-scene.svg)

The two readings are sample values. In [the code that draws this house](examples/fresco.mjs), I attached the inverter to the solar installation and the thermostat to a room. Bellotto works out where to put the labels. I don’t have to store pixel coordinates for either device.

## One apartment, two drawings

I find it easier to follow the doors and corridors on a floor plan. When I’m trying to work out what I’ll see from the balcony, I want the walls and furniture back.

| Floor plan · Ink | Isometric view · Storybook |
| --- | --- |
| ![Floor plan with bedrooms along one side of the corridor and a balcony off the living room](docs/images/family-plan.svg) | ![The same apartment with beds, dining table, kitchen and balcony furniture](docs/images/family-rooms.svg) |

Both drawings come from the same scene.

```js
import { apartment, createScene } from '@pruefwerk/bellotto'

const scene = createScene(apartment('family'))
const plan = scene.render({ view: 'floor', style: 'ink' })
const rooms = scene.render({ view: 'isometric', style: 'storybook' })
```

## Try it locally

From a checkout of this repository, use Node.js 24 and npm. If you use Nix, `nix develop` provides the development environment.

```sh
npm ci --ignore-scripts
npm run build
```

Open **`dist/gallery.html`** to explore the drawings or **`dist/tour.html`** to walk through Juniper House, Birch House or the studio. Both run locally. You can also run `node examples/fresco.mjs` to recreate the opening drawing in `dist/fresco-scene.svg`.

### A detail I like about the tour

Two rooms can share a perfectly good doorway and still be impossible to walk between. Put a cupboard close enough to the opening and there’s no longer room to squeeze past.

The [path tests](tests/tourPaths.test.mjs) cover that distinction. The [navigation code](src/tour/tourPaths.js) checks the space on both sides of the doorway and takes the visitor’s radius into account.

## Draw a building

The library and CLI run on Node.js 22 or later. Bellotto ships as ES modules with TypeScript declarations and has no runtime npm dependencies. To use it in another project, install it from your local checkout.

```sh
npm install "/path/to/bellotto"
```

Save this as `house.mjs` in your project and run `node house.mjs`.

```js
import { writeFileSync } from 'node:fs'
import { block, createScene, site } from '@pruefwerk/bellotto'

const house = block('house', 'L', { floors: 3, roof: 'gabled' })
const model = site([house], 'Courtyard House')
const scene = createScene(model)

writeFileSync('house.svg', scene.render({ view: 'site', style: 'storybook' }))
```

![Courtyard House, an L-shaped three-storey building with two gabled wings and rooftop solar panels](docs/images/courtyard.svg)

For a view through the floors, the [Fresco section](docs/api.md#fresco-section) shows how the rooms, stairs and building services fit together.

![Illustrated building section with a basement plant room, three residential floors, a stairwell and roof services](docs/images/section.svg)

The [Fresco cutaway](docs/api.md#fresco-cutaway) at the top uses a fixed facade and equal room widths. I use it to illustrate where things are. For the layout of a particular apartment, use its floor plan.

## Work with your own model

If you already have a site model, save it as `site.json` and pass its contents to `parseDocument`. For a sample, use the [spatial model](examples/spatial.json) included in the package.

```js
import { readFileSync, writeFileSync } from 'node:fs'
import { createScene, parseDocument } from '@pruefwerk/bellotto'

const model = parseDocument(readFileSync('site.json', 'utf8'))
const scene = createScene(model)

writeFileSync('site.svg', scene.render({ view: 'site', style: 'technical' }))
```

Keep the JSON model if you plan to edit or render it again. See the [developer guide](docs/api.md#models-and-identity) for document versions and how to link furnished apartments into sites.

## Add a viewer to a browser app

### Interactive SVG

Call `mountApartment(host)` with a dedicated element after your app mounts it in the DOM. Give the host enough space to display the drawing.

```js
import { apartment, createScene } from '@pruefwerk/bellotto'
import { createViewer } from '@pruefwerk/bellotto/viewer'

export function mountApartment(host) {
  const scene = createScene(apartment('family'))
  return createViewer(host, scene, { view: 'isometric', style: 'ink' })
}
```

Use the returned viewer to change the view with `viewer.update({ view: 'floor' })`, get the current drawing with `viewer.exportSVG()`, and clean up with `viewer.destroy()` when the host unmounts. Pass a distinct `prefix` when mounting multiple drawings on the same page. The [developer guide](docs/api.md#live-annotations) shows how to share live annotations across viewers.

### Walk through an apartment

Give the host a height such as `75vh` and call `mountTour` after the element enters the DOM. The viewer falls back to an interactive SVG plan when WebGL 2 is unavailable.

```js
import { apartment } from '@pruefwerk/bellotto'
import { compileTour, createTourViewer } from '@pruefwerk/bellotto/tour'

export function mountTour(host) {
  const plan = compileTour(apartment('family'))
  return createTourViewer(host, plan, { lighting: 'day' })
}
```

Call `viewer.destroy()` when the host unmounts. The [tour guide](docs/tours.md) covers navigation and controls.

## Use the CLI

From your application directory, generate a model, validate it, and render it.

```sh
npm exec -- bellotto new L > house.json
npm exec -- bellotto validate house.json
npm exec -- bellotto render house.json --view=site --style=storybook > house-cli.svg
```

Run `npm exec -- bellotto catalog` to list the supported forms, roofs, styles, and views.

<details>
<summary>Import paths and optional modules</summary>

| Import path | Use it for |
| --- | --- |
| `@pruefwerk/bellotto` | Creating and loading models, rendering SVG, and editing scenes |
| `@pruefwerk/bellotto/engine` | Geometry, apartment rendering, and DXF without the full viewer |
| `@pruefwerk/bellotto/viewer` | Mounting interactive drawings |
| `@pruefwerk/bellotto/tour` | Compiling tours and mounting the WebGL 2 viewer with an SVG plan |
| `@pruefwerk/bellotto/retained` | Updating drawing layers in an existing DOM |
| `@pruefwerk/bellotto/styles` | Importing the optional `indigo` and `orchard` palettes |
| `@pruefwerk/bellotto/element` | Registering a web component with `registerArchitecture` |
| `@pruefwerk/bellotto/worker` | Bundling a dedicated module worker for rendering |
| `@pruefwerk/bellotto/geometry` | Low-level site compilation and geometry utilities |
| `@pruefwerk/bellotto/schema` | The JSON Schema resource |

</details>

## Build the docs and check the package

| Command | Result |
| --- | --- |
| `npm run docs` | Builds the apps and generates the offline guide at `dist/index.html`. |
| `npm run pages:build` | Builds the guide, apps, examples, and both benchmark reports under `dist/pages/`, with a searchable API reference at `dist/pages/api/index.html`. |
| `npm run package:check` | Builds a local tarball under `dist/pkg/` and verifies it by installing it offline. Run this in Bash or another POSIX shell. |

Run the development checks from the Bellotto source checkout.

```sh
npm test
npm run typecheck
npm run check:api
```

The Nix dev shell also provides Prettier for `npm run format:js` and `npm run format:js:check`. Use `nix fmt` for Nix files. See the [contribution guide](CONTRIBUTING.md) for development and review practices.

To regenerate the five drawings in this README, run [`node scripts/readme-images.mjs`](scripts/readme-images.mjs) from the repository root. The SVGs live in `docs/images/` so they remain visible on GitHub between builds.

## License

Bellotto is source-available under the [Bellotto Internal Business Source Available License 1.1](LICENSE) (`LicenseRef-Bellotto-IBSA-1.1`). See the [developer guide](docs/api.md#deployment-and-licensing) for terms that apply when using the library or distributing generated drawings.
