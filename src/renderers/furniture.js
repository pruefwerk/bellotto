// Components use normalized local dimensions. The host applies rotation and projection.
export function parts(k) {
  const a = []
  const wood = '#c8a47a',
    oak = '#e4cbaa',
    white = '#fcfcfb',
    linen = '#e4eef8',
    blue = '#89afd1',
    steel = '#8e9fb3',
    dark = '#41566b',
    mint = '#87b5a2',
    glass = '#b5dae2'
  const box = (x, y, z, w, d, h, c) => a.push([x, y, z, w, d, h, c])
  const solid = (c, h = 1) => box(0, 0, 0, 1, 1, h, c)
  const legs = () => {
    for (const u of [0.05, 0.87]) for (const v of [0.05, 0.87]) box(u, v, 0, 0.08, 0.08, 0.9, wood)
  }
  switch (k) {
    case 'bed':
    case 'singleBed':
    case 'cot':
    case 'bunk':
      solid(wood, 0.48)
      box(0.01, 0.01, 0.48, 0.98, 0.98, 0.23, white)
      for (const u of [0.06, 0.51]) box(u, 0.045, 0.71, 0.42, 0.18, 0.2, linen)
      box(0.01, 0.28, 0.71, 0.98, 0.71, 0.22, blue)
      box(0.01, 0.27, 0.93, 0.98, 0.1, 0.07, linen)
      if (k === 'bunk') {
        const b = a.splice(0)
        for (const n of [0, 0.55])
          for (const [x, y, z, w, d, h, c] of b) box(x, y, z * 0.45 + n, w, d, h * 0.45, c)
      }
      break
    case 'sofa':
    case 'armchair':
    case 'chair':
      solid(steel, 0.33)
      box(0, 0, 0.33, 1, 0.21, 0.67, blue)
      for (const x of [0, 0.88]) box(x, 0.21, 0.33, 0.12, 0.79, 0.43, blue)
      for (const x of [0.13, 0.505]) box(x, 0.24, 0.33, 0.365, 0.73, 0.23, linen)
      break
    case 'table':
    case 'coffeeTable':
    case 'desk':
    case 'sideTable':
    case 'bench':
    case 'stool':
      legs()
      box(0, 0, 0.89, 1, 1, 0.11, oak)
      break
    case 'toilet':
    case 'bidet':
      box(0.17, 0.13, 0, 0.66, 0.68, 0.44, white)
      box(0, 0.1, 0.44, 1, 0.87, 0.13, white)
      box(0.18, 0.32, 0.57, 0.64, 0.48, 0.01, glass)
      box(0.02, 0, 0, 0.96, 0.26, 1, linen)
      break
    case 'basin':
    case 'sink':
    case 'bath':
      solid(k === 'sink' ? oak : white, 0.84)
      box(0, 0, 0.84, 1, 1, 0.07, white)
      box(0.1, 0.13, 0.91, 0.8, 0.76, 0.01, glass)
      box(0.45, 0.02, 0.91, 0.1, 0.21, 0.09, steel)
      break
    case 'shower':
      solid(white, 0.07)
      box(0, 0, 0.07, 1, 0.04, 0.93, glass)
      box(0, 0.04, 0.07, 0.04, 0.96, 0.93, glass)
      box(0.02, 0.48, 0.87, 0.28, 0.14, 0.03, steel)
      break
    case 'washer':
    case 'dryer':
    case 'dishwasher':
    case 'oven':
      solid(linen)
      box(0.12, 1, 0.17, 0.76, 0.02, 0.56, dark)
      box(0.2, 1.02, 0.25, 0.6, 0.01, 0.4, glass)
      break
    case 'hob':
      solid(oak, 0.94)
      box(0, 0, 0.94, 1, 1, 0.04, dark)
      for (const x of [0.13, 0.58])
        for (const y of [0.13, 0.58]) box(x, y, 0.98, 0.29, 0.29, 0.02, steel)
      break
    case 'shelf':
    case 'wardrobe':
    case 'cabinet':
    case 'dresser':
    case 'island':
    case 'counter':
      solid(wood, 0.94)
      box(0, 0, 0.94, 1, 1, 0.06, k === 'island' || k === 'counter' ? linen : oak)
      if (k === 'shelf') {
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 7; j++)
            box(
              0.04 + j * 0.135,
              0.97,
              0.04 + i * 0.22,
              0.12,
              0.06,
              0.17,
              [blue, mint, linen][(i + j) % 3],
            )
      } else for (const x of [0.02, 0.51]) box(x, 1, 0.08, 0.47, 0.02, 0.83, oak)
      break
    case 'stairs':
    case 'ramp':
      for (let i = 0; i < 12; i++) box(0, i / 12, 0, 1, 1 / 12, (i + 1) / 12, oak)
      break
    case 'plant':
    case 'planter':
      box(0.12, 0.12, 0, 0.76, 0.76, 0.43, wood)
      for (const x of [0.08, 0.32, 0.62])
        box(x, 0.19, 0.43, 0.3, 0.62, x === 0.32 ? 0.57 : 0.36, x === 0.32 ? '#568b77' : mint)
      break
    case 'mirror':
    case 'tv':
    case 'monitor':
      solid(k === 'mirror' ? glass : dark)
      break
    case 'rug':
      solid('#d0b1a1')
      break
    case 'radiator':
    case 'heatPump':
    case 'vent':
    case 'rack':
    case 'manifold':
    case 'towelRail':
      solid(steel)
      for (let i = 0; i < 8; i++) box(0.04, 0.99, 0.04 + i * 0.12, 0.92, 0.02, 0.07, linen)
      break
    default:
      solid(['tank', 'fridge', 'boiler', 'light'].includes(k) ? linen : steel)
  }
  return a
}
