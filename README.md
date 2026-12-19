# Bellotto

Bellotto renders buildings, sites, and furnished apartments as SVG. Use it from Node.js to generate drawings or mount an interactive viewer in a browser app.

**`@pruefwerk/bellotto`** · Node.js 22+ for the library and CLI. The runtime has no npm dependencies.

## Build from source

Use Node.js 24 and npm. If you use Nix, run `nix develop` or run `direnv allow` once with the direnv shell hook enabled. From the Bellotto source checkout, install the locked development dependencies and run the build.

```sh
npm ci --ignore-scripts
npm run build
```

The package exports ES modules from `src/`. The build regenerates the JSON Schema and example drawings and writes standalone apps to `dist/`.

## Use Bellotto in a local project

From your application directory, install the package using the path to your Bellotto checkout.

```sh
npm install "/path/to/bellotto"
```

Bellotto uses ES modules and includes TypeScript declarations. Use `import` in a `.mjs` file, in a project with `"type": "module"`, or in a browser app built with a bundler that resolves npm imports.

## Render an SVG in Node.js

Save this as `house.mjs`, then run `node house.mjs` and open `house.svg`. The example creates an L-shaped, three-storey building and renders the site.

```js
import { writeFileSync } from 'node:fs'
import { block, createScene, site } from '@pruefwerk/bellotto'

const house = block('house', 'L', { floors: 3, roof: 'gabled' })
const model = site([house], 'Courtyard House')
const scene = createScene(model)

writeFileSync('house.svg', scene.render({ view: 'site', style: 'storybook' }))
```

Open `dist/gallery.html#fresco-section` to explore a [Fresco section](docs/api.md#fresco-section) with labeled rooms and equipment. The build also writes `examples/fresco-section.svg`.

For a [Fresco cutaway](docs/api.md#fresco-cutaway) with an open top floor and a lifted tile roof, open `dist/gallery.html#fresco` after building. The standalone SVG is in `examples/fresco.svg`. To render the cutaway from a site model with sample device readings, run `node examples/fresco.mjs` and open `dist/fresco-scene.svg`.

If you already have a site model, save it as `site.json` and pass its contents to `parseDocument`. For a sample, use the [spatial model](examples/spatial.json) included in the package.

```js
import { readFileSync, writeFileSync } from 'node:fs'
import { createScene, parseDocument } from '@pruefwerk/bellotto'

const model = parseDocument(readFileSync('site.json', 'utf8'))
const scene = createScene(model)

writeFileSync('site.svg', scene.render({ view: 'site', style: 'technical' }))
```

Keep the JSON model if you plan to edit or render it again. See the [developer guide](docs/api.md#models-and-identity) for document versions and how to link furnished apartments into sites.

## Mount a viewer in the browser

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

## Explore a 3D tour

Open `dist/tour.html` after building to explore Juniper House, Birch House or a studio offline. In a browser app, give the host a height such as `75vh` and mount the viewer after the host enters the DOM.

```js
import { apartment } from '@pruefwerk/bellotto'
import { compileTour, createTourViewer } from '@pruefwerk/bellotto/tour'

export function mountTour(host) {
  const plan = compileTour(apartment('family'))
  return createTourViewer(host, plan, { lighting: 'day' })
}
```

Call `viewer.destroy()` when the host unmounts. The [tour guide](docs/tours.md) covers navigation and the SVG plan available when WebGL 2 is unavailable.

## Choose an import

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

## Use the CLI

From your application directory, generate a model, validate it, and render it.

```sh
npm exec -- bellotto new L > house.json
npm exec -- bellotto validate house.json
npm exec -- bellotto render house.json --view=site --style=storybook > house-cli.svg
```

Run `npm exec -- bellotto catalog` to list the supported forms, roofs, styles, and views.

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

## License

Bellotto is source-available under the [Bellotto Internal Business Source Available License 1.1](LICENSE) (`LicenseRef-Bellotto-IBSA-1.1`). See the [developer guide](docs/api.md#deployment-and-licensing) for terms that apply when using the library or distributing generated drawings.
