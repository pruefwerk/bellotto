import { parts } from '../renderers/furniture.js'
import { spin } from '../engine/polygon.js'

// The shared fallback uses the part order declared by furniture.js. In particular
// glass and upholstery are explicit choices, independent of the SVG palette.
function finish(kind, i) {
  switch (kind) {
    case 'sofa':
      return i ? 'leather' : 'wood'
    case 'armchair':
    case 'chair':
      return i ? 'fabric' : 'wood'
    case 'bed':
    case 'singleBed':
    case 'cot':
    case 'bunk':
      return i % 6 === 0 ? 'oak' : i % 6 === 4 ? 'fabric' : 'linen'
    case 'table':
    case 'coffeeTable':
    case 'sideTable':
    case 'desk':
    case 'stool':
    case 'bench':
      return i === 4 ? 'oak' : 'wood'
    case 'wardrobe':
    case 'shelf':
    case 'dresser':
    case 'stairs':
    case 'ramp':
      return 'oak'
    case 'island':
    case 'counter':
    case 'cabinet':
      return i === 1 ? 'stone' : 'oak'
    case 'sink':
    case 'basin':
    case 'bath':
      return i === 3 ? 'metal' : i === 2 ? 'glass' : !i && kind === 'sink' ? 'oak' : 'ceramic'
    case 'shower':
      return !i ? 'ceramic' : i === 3 ? 'metal' : 'glass'
    case 'toilet':
    case 'bidet':
      return 'ceramic'
    case 'washer':
    case 'dryer':
    case 'dishwasher':
    case 'oven':
    case 'hob':
      return i === 1 ? 'screen' : 'metal'
    case 'tv':
    case 'monitor':
      return 'screen'
    case 'plant':
    case 'planter':
      return i ? 'leaf' : 'ceramic'
    case 'rug':
    case 'curtain':
      return 'fabric'
    case 'light':
    case 'picture':
      return 'linen'
    default:
      return 'metal'
  }
}

export function fittings(item, z, owner, draw, detail) {
  const { kind, width, depth, height, rotation } = item
  const soft = !item.parts && ['sofa', 'armchair'].includes(kind)
  for (const [i, [x, y, bottom, w, d, h, color]] of (item.parts ?? parts(kind)).entries()) {
    const [dx, dy] = spin([(x + w / 2 - 0.5) * width, (y + d / 2 - 0.5) * depth], rotation)
    const center = [item.x + dx, item.y + dy, z + item.z + (bottom + h / 2) * height]
    const size = [w * width, d * depth, h * height]
    const radius = soft ? (i ? 0.07 : 0.022) : 0
    draw.box(owner, item.parts ? color : finish(kind, i), center, size, rotation, radius)
  }
}
