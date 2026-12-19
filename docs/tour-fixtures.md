# Tour fixture coverage

The tour uses the apartment catalog in `src/engine/apartment.js`. Coordinates are metres. A fixture rotates in degrees about its footprint centre, with its bottom at the level elevation plus its own z offset. The local front points along positive Y. The renderer preserves source rotations, including independently placed dining chairs that face away from a table. It adds no furniture to empty spaces.

The table covers all 63 catalog kinds. **Detailed** means the kind has shaped components or fitted joinery. **Simplified** means the representation prioritizes its outline and orientation. **Block** marks a plain footprint extrusion.

| Kinds | Coverage | What appears |
| --- | --- | --- |
| `sofa`, `armchair` | Detailed | Raised wood plinth, inclined back, rolled arms, crowned seats, tapered feet. High detail adds piping. |
| `chair`, `stool`, `bench`, `table`, `desk` | Detailed | Splayed legs and profiled tops. Chair has bent plywood back and padded seat. |
| `coffeeTable`, `sideTable` | Detailed | Oval top with tapered legs or turned pedestal. |
| `bed`, `singleBed`, `bunk`, `cot` | Detailed | Timber frame, mattress, shaped pillows, folded duvet and a draped throw. Bunk has a ladder. Cot has slats. |
| `wardrobe`, `shelf`, `dresser` | Detailed | Carcass with shelves or separate doors and drawers with pulls. |
| `cabinet`, `island`, `counter`, `sink` | Detailed | Recessed plinth, painted fronts and stone top. The sink has a metal bowl and short tap. |
| `oven`, `hob`, `fridge`, `dishwasher`, `washer`, `dryer` | Detailed | Appliance fronts, burners, controls, handles and circular laundry doors as appropriate. |
| `bath`, `basin`, `toilet`, `bidet`, `shower` | Detailed | Hollow ceramic profiles or glazed cubicle, fittings and tray. |
| `plant`, `planter` | Detailed | Turned pot, soil, stem and overlapping curved leaves. |
| `hood`, `radiator`, `towelRail`, `grabRail` | Simplified | Hood and flue or bars and supports. |
| `boiler`, `tank`, `pipe`, `basket`, `bin` | Simplified | Closed cylinders or open vessels without connections. |
| `manifold`, `heatPump`, `vent`, `rack` | Simplified | Housing with a slatted face. |
| `panel`, `socket`, `switch`, `light` | Simplified | Plate and inset or a pendant shade. |
| `tv`, `monitor`, `mirror`, `picture` | Simplified | Static framed surfaces, tinted mirror and abstract prints varied by owner ID. |
| `curtain`, `blind`, `rug`, `parasol` | Simplified | Folds, slats, layered border or pole and canopy. |
| `ramp`, `stairs` | Simplified | Sloping surface or stepped mass. Floor connections are handled independently. |
| `pump`, `grill`, `bicycle` | Block | Metallic extrusion using the catalog dimensions. |

Explicit `item.parts` takes precedence over these profiles and preserves each normalized box and supplied hex color. The shared SVG furniture primitives provide a box fallback for unhandled kinds. The existing model validator governs accepted kinds. Geometry is procedural, with no imported assets or textures.

Run `node --test tests/tourFittings.test.mjs tests/profiles.test.mjs` to check catalog coverage, bounds, floor contact, normals, winding of rounded boxes, rotation, ownership and per-fixture triangle budgets. These are geometry checks. They do not certify every fixture at every possible proportion.
