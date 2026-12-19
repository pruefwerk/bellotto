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
