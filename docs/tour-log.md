# Architectural tours • engineering log

Base `a49ac0647ea30a9e288f4405bad6d6407e6196ca` fetched from origin/main.
Local branch `feature/webgl-architectural-tours`, worktree `/private/tmp/bellotto-webgl-tours`.
Use `git log --reverse --oneline a49ac06..HEAD` for checkpoints. Review artifacts live in ignored `dist/tour-review/`.

## P0 • baseline and decision

Node 24.22.1, macOS arm64. Ran `npm ci --ignore-scripts --offline`, `npm test` (222 passed), `npm run typecheck`, `npm run check:api` and `npm run package:check` (all passed). Packed/unpacked bytes 230923/987507. Gallery 135482, workbench 655502, styles 613519 bytes. SHA256 residential-section.svg 389971877d37318ed7c7b404e859b474411e8bbbbfdf677337bee0efb62f949a and fresco.svg f72f0f06e59e30198a32b18e3202ae6071465157e496d6c8651d2c0d0301af03.

`node "$KIT/probe-bellotto.mjs" > dist/tour-review/probe.json` reproduced 22+0 site, 3860+144 unit and 4704+144 placed triangles. The seven floats per vertex store relative XYZ and shaded RGBA. Restoring unit origin (6.05,5.95,0) still leaves local points. Placed interior already applied placement relative to wing. Site geometry uses world positions before rebasing. Spatial index maps L1 from (1.75,7.8875,3.1) to (13.85,19.9275,3.1), agreeing with openApartment inherited anchor to 1e-14 m. Birch apartments start at Z 0, 3.1, 5.95.

Decision: use validated documents, topology and semantic fixture kinds in an opt-in compiler. Keep existing streams unchanged. In furniture.js six boxes reach surfaces.fixturePrisms and mesh.makeChunk, which loses normals and semantic roles. Use real profiles before that step. wallSegments splits openings before wallGeometry shades them. Use the same jambs for planning and rendering. Site union faces and facadePanels own the exterior (solar court has seven mounts). Use linked apartment openings indoors where a facade overlay would seal a window. Keep source addresses for markers via anchors.js and markerChannel.js. Geometry preview and SVG acceleration retain their orthographic contracts. Budget separate static mesh, dynamic camera and overlay updates. Fall back to the model plan if WebGL2 fails.

Matched kit study SHA. Exercised 0–4, drag, wheel, reset, plan, light and Escape in Chromium 158.0.8127.18 ANGLE SwiftShader. See study0–4.png and study-plan.png. Lake House was unavailable on retries. Used written direction only. Run `node tests/tour/silhouette.mjs`, open dist/tour-review/silhouette.html at 1440×700. In silhouette.png MSAA cleans aliasing but preserves knife edges. 5-step fillets cost up to 1452 triangles vs 12 per box, reveal seat breaks and shape the arms. Need separate upholstery profiles and coarser distant geometry. Both primitive tests passed.

## P1 • automatic composition

`npm run build` and `node --test tests/tour*.test.mjs` passed (10 tests). Chromium file previews p1-{overview,living,map,studio}.png verify both generated examples, round trip and interior entry. Room and item ordering changes preserve destination. The rotated 10 km fixture uses CPU doubles, with rebasing at level bounds before typed array upload. Errors under 1e-6 m and inverse ray residual below .001 CSS pixel in the tested projections. Triples use right-handed XY with +Z up. Camera projection and pins share the same basis as the shader. Positions indexed by qualified room IDs, no meshes per stop. First pass issues: labels near opening edges, flat lighting, hollow cut walls, box plant, repeating bedroom names. Conservative grid, region cell, wall and fixture samples may miss a small usable pocket. Reject with a reason rather than moving through obstacles.

## P2 • profiles and light

`node --test tests/profiles.test.mjs tests/tour*.test.mjs` passed (13). Rebuilt and ran `python3 tests/tour/review.py` twice with KIT, Playwright and CHROMIUM_PATH. Reviewed fixed pairs, seated and standing, close crop, contact sheet and 390×844. Camera positions and vertical FOV match the study, whose horizontal basis is mirrored relative to our right-handed view. The isolated fixture silhouette pass removes walls, so more distant objects also appear. See p2/ and the final regenerated review.json for model hashes.

The old seat had an angular outer contour even with MSAA. The first loft still showed facets at cushion corners. Concentrating ring samples near diagonals corrected that close up. Separate inclined backs, piping, tapered feet and rolled arms cost 7652 triangles per high sofa versus 1636 low. Expanded portrait FOV to avoid cropping both arms. Shading uses a re-based directional depth map, filtered comparisons, linear-light response, mipmapped procedural noise and an analytic footprint field. Dusk and night add a local ceiling wash. Contact and lamp fields approximate rooms with oriented rectangles and can bleed across irregular boundaries. Glazing is sorted per part, without refraction. P3 needs to cover perimeter seams and the other room families.

## P3 • property detail

Built the standalone file, ran the profiles and tour suites (20 passed), inspected Juniper, Birch, the eight furnished Juniper rooms, mirrored comparisons and glazing. See juniper.png, dollhouse.png, j1–8.png, birch-street.png, glazing.png, junction.png, matched.png and [catalog](tour-fixtures.md). Juniper is a public site with one placed family unit, custom prints, three anchors and ordinary site features. Shrubs are small tree features. The kitchen, wardrobe and upholstery profiles also appear on untouched family and studio units. Three utility kinds still use blocks. Landscaping is stylized, water has no reflections and night lights approximate a room wash.

Use the union perimeter and clipped facade apertures for the exterior. Explicit schedules (even empty) win, otherwise linked openings within 9 cm of that wall apply. Inset and mismatched openings have diagnostics. The demo explicitly enables presentation windows on unspecified edges, trim and paving. The interior always uses the source unit openings. Site circulation is geometric, a unit stair fixture alone provides no proof of a walkable connection. Site furnishings use distant profiles, while a floor uses projected size with hysteresis at 32 and 44 pixels per metre. Close views retain high detail unless overridden. Geometry tests cover tier identity, seven Solar Court mounts, setbacks, cuts and elevated levels.

## P4 • movement and selection

Physical routing starts with the existing scene or spatial-index graph. Visibility A* caps at 600 nodes and sweeps a cylinder against full wall, jamb and obstacle footprints. Portals have padded approach intervals, which are conservative at oblique angles. A short fade replaces travel when either end or the path cannot be certified. Arclength easing stays on the validated polyline and bounds the frame step to 120 ms of motion. Slow devices extend elapsed time. The visitor never ascends a stair automatically. The selector makes a level transfer. Optional closed and locked extension fields also close the rendered opening.

The initial Juniper kitchen and Birch dining eyes were isolated by furniture. Preferring reachable candidates fixed both while retaining the original living views. Ran 34 profiles and tour tests and the emitted-file interaction.py in Chromium. Reversing while crossing Birch produced depart, cancel, depart, arrive and the cancelled Promise returned false. The same test exercises Walk, keyboard control, plan return, focus, selection, all three apartments, midflight disposal and mobile layouts. See interaction.json and juniper-{390,844,1440,plan}.png. record.py uses real time and the rendered locator for the continuous path, and reuses the emitted library with supplemental source fixtures in memory for floor transfer, disconnected and blocked cases.

## P5 • integration and reproducibility

Use the self-contained HTML or the [typed opt-in entry](tours.md). There are no added runtime packages. The tour script is built separately. Art, shader code, procedural meshes and showcase are original work in the existing Bellotto project. The kit and its study camera poses are review inputs only. No Lake House assets were used. All evidence, the demo, machine-readable captures and the video are local under dist. No publication.

The shared-channel browser test mounts two tours and the existing site and unit SVG viewers. It holds camera and selection through 1,000 updates with zero architecture rebuilds, zero uploads and zero bytes uploaded. After L1 retained “Value 999”, changing the kitchen during movement, switching units and reopening A preserved the values. B was unchanged. Shrinking one sofa rebuilt one fixture, reused 36 and replaced the active low tier once (1,701,272 bytes). CPU reuse is per level and fixture. The GPU has one combined active mesh. Changing just the site name while inside that apartment reused both. A replacement must have a newer revision. Invalid changes leave the previous scene and subscriptions intact.

Twenty mount, visit and destroy cycles returned tracked listener scopes, subscriber counts and estimated GPU storage to zero. Verified zero width, resize, two simultaneous hosts, deliberately broken shader compilation, forced SVG operation, actual WEBGL_lose_context loss and restoration, and Chromium file and HTTP standalone startup with no extra requests. Playwright WebKit 26.5 also reported WebGL 2 for offline entry and plan interaction. This is a desktop browser run with emulated viewports. No physical phone measurement.

### Replay

Use Node 24, npm, the repository’s pinned Prettier, Python 3.12 with Playwright, Chromium, WebKit and the Playwright ffmpeg binary, plus ImageMagick. Set KIT to the extracted study directory and CHROMIUM_PATH to the Chromium executable. Set PLAYWRIGHT_BROWSERS_PATH if using a non-default browser cache. Commands below run from the worktree root.

```sh
npm ci --ignore-scripts --offline
npm run build
npm test
npm run typecheck
npm run check:api
npm run package:check
npm run pages:build
npm run format:js:check
git diff --check
git diff --check a49ac0647ea30a9e288f4405bad6d6407e6196ca...HEAD
git status --short --branch
node --test tests/profiles.test.mjs tests/tour*.test.mjs
node tests/tour/silhouette.mjs
python3.12 tests/tour/interaction.py
python3.12 tests/tour/lifecycle.py
python3.12 tests/tour/review.py
TOUR_DRIVER=metal python3.12 tests/tour/record.py
python3.12 tests/tour/performance.py
```

The Python checks are explicit because npm test runs top-level Node tests. The performance command runs three 30-second traces and a separate software smoke when Metal is available. The comparison script verifies the kit SHA and compares the embedded model to a fresh public compiler output, then measures daylight render repeatability on the same driver. It saves the source commit and hashes in review.json. The two columns in matched.png are the original study and new renderer. The panels in showcase.png are generated viewpoints. The locator track and transfer reasons are in navigation.json. The visit.webm recording uses real browser time. The last three scenarios supply existing linked and altered studio inputs to the emitted library in memory.

### Measurements

On the Apple M3 Max, Chromium 158.0.8127.18 reported ANGLE Metal. Birch apartment A at 1440×900 DPR 1 used high detail, 56,422 triangles, 12 scene draw calls plus an occasional shadow pass, 2,860,432 uploaded architecture bytes, 21,123,131 estimated GPU bytes excluding the default framebuffer, and 6,680,466 peak cache bytes. Cold load through two animation frames was 400.5 ms, including 79.4 ms plan compilation, 252.5 ms mounting and 36.7 ms geometry generation within the mount. The second validation at mount trades cold time for stale plan checks.

| Warmed trace | Intervals | p50 ms | p95 ms | p99 ms | Worst ms | Estimated missed 60 Hz slots | GL frames |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Orbit | 1801 | 16.7 | 16.8 | 16.8 | 16.8 | 0 | 1798 |
| Guided visits | 1801 | 16.7 | 16.7 | 16.8 | 16.8 | 0 | 1801 |
| 1,000 updates | 1801 | 16.7 | 16.8 | 16.8 | 16.8 | 0 | 0 |

All three traces used browser animation timestamps over 30.016 seconds each. Four visits completed and the fifth began. No architectural rebuilds, uploads or fallbacks during the traces. Marker frames measure overlay work. This meets the initial desktop p95 goal for this configuration. It does not measure GPU completion latency. An earlier run with only orbit warmup saw a 316.8 ms first-visit stall, equivalent to 18 missed slots (performance-first.json). We culled distant collision edges and warmed up each scenario separately. The repeat did not reproduce the stall and its cause remains uncertain. The pre-refinement SwiftShader sanity runs were very slow (orbit and visit p95 567 and 667 ms). The marker smoke had only three samples. Concurrent CPU tests during software checks make those times unsuitable for comparison. No mobile throughput claim.

Repository checks passed with 265 Node tests and all eight API entries. Archive inspection counted 110 files, including 21 tour runtime and declaration files, 289,917 compressed bytes and 1,170,456 unpacked bytes. The local demo was 755,297 bytes. Gallery, workbench and styles sizes and both SVG hashes match P0. The installed offline consumer used both JS and TypeScript. Local Pages contained 12 apps, 80 examples and both benchmark reports.

### Final inspection

A close view of the lintel showed coincident wood and plaster undersides. The head frame now occupies the full 45 mm below the plaster. Its clear aperture remains 2.08 m. The first reachable dining pose looked at a window because a rectangular table was scored as one-sided. The compiler now scores both sides equally. This keeps both chairs and the table visible in Birch, while Juniper looks across its dining area toward the living room. Added numeric checks to the shell and route tests, inspected both revised views and remeasured the full route. Remaining limits include occasional close crops and source chairs facing away from their table. The trees are stylized, and the neutral sky beyond the site edge has no distant scenery.
