import { group, times, path, use } from './symbols.js'

// Reuse small sprays of pigment instead of embedding a raster texture.
export function gardenPaint() {
  let seed = 127
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const marks = (count, draw) =>
    times(count, () => {
      const angle = random() * Math.PI * 2
      const radius = Math.sqrt(random())
      return draw(
        Math.round(Math.cos(angle) * radius * 34),
        Math.round(Math.sin(angle) * radius * 26),
      )
    })
  const foliage = ['#414a24', '#576028', '#788337', '#a6a443', '#d8bc5c', '#fbe291']
  const spray = (tone) =>
    marks(112, (x, y) => {
      const c = foliage[Math.max(0, Math.min(5, Math.round(tone + random() * 2 - y / 19)))]
      return (
        ' <path fill="' +
        c +
        '" transform="translate(' +
        x +
        ' ' +
        y +
        ') rotate(' +
        Math.round(random() * 136 - 68) +
        ')" d="M0 4Q-4 -1 0 -7Q4 -2 0 4Z"/>'
      )
    })
  const branch = (x, y, s) =>
    group(
      x,
      y,
      path('M0 0Q-5 -14 -22 -21Q-9 -18 -3 -12L-7 -35L-2 -16L14 -31L1 -10Z', '#634127') +
        use('oliveDark', 1, -25, 0.82) +
        use('oliveLight', -11, -38, 0.8) +
        use('oliveLight', 19, -33, 0.51),
      s,
    )
  const olive =
    '<ellipse cx="9" cy="-2" rx="43" ry="9" fill="#53451e" opacity=".29"/>' +
    path(
      'M-16 0C-2 -9 -17 -34 -3 -58L-27 -90L-47 -96L-29 -95L-37 -114L-22 -92L-6 -76L-14 -121L0 -72L25 -105L23 -131L29 -109L53 -132L30 -99L5 -62Q-4 -22 9 -3L15 0L0 -3Z',
      '#84522e',
      '#483523',
      1.2,
    ) +
    path(
      'M-10 -4Q-4 -13 -8 -29L-2 -50L-4 -28L2 -7M-2 -63L-24 -90L-6 -74L-9 -98L-1 -71L22 -98Z',
      '#cc9555',
    ) +
    path('M-3 -5Q-10 -34 1 -58M-4 -56L-12 -70M-19 -82L-25 -92', 'none', '#442f1b', 1.6) +
    [
      [-46, -87, 0.96],
      [-22, -99, 1.3],
      [13, -100, 1.45],
      [41, -111, 1.1],
      [4, -139, 1.1],
      [-29, -138, 1.04],
      [29, -144, 0.87],
      [-63, -107, 0.8],
      [-11, -86, 0.63],
      [55, -90, 0.7],
    ]
      .map((args) => branch(...args))
      .join('')
  const lavender = times(22, (i) => {
    const x = Math.round(random() * 39) - 19
    const y = Math.round(random() * 24) - 53
    return (
      path('M0 0Q' + x + ' -19 ' + x + ' ' + y, 'none', '#5a6427', 1) +
      group(
        x,
        y,
        path('M0 0l-3 3 2 3 -2 2 3 5 2-6 -1-1 2-3Z', ['#634375', '#8560a0', '#b79abd'][i % 3]),
      )
    )
  })
  const grain = times(
    3,
    (i) =>
      '<path d="' +
      times(
        180,
        () => 'M' + Math.floor(random() * 96) + ' ' + Math.floor(random() * 96) + 'l1 -.4',
      ) +
      '" stroke="' +
      ['#a26b3c', '#fffefa', '#f7a94b'][i] +
      '" stroke-width="' +
      (i + 0.8) +
      '" opacity=".19"/>',
  )
  return (
    '<g id="oliveDark">' +
    spray(0) +
    '</g><g id="oliveLight">' +
    spray(2) +
    '</g><g id="olive">' +
    olive +
    '</g><g id="lavender">' +
    lavender +
    '</g>' +
    '<pattern id="tooth" patternUnits="userSpaceOnUse" width="96" height="96">' +
    grain +
    '</pattern>' +
    '<pattern id="grass" patternUnits="userSpaceOnUse" width="90" height="60"><rect width="90" height="60" fill="#beb55d"/>' +
    times(
      4,
      (i) =>
        '<path fill="none" stroke="' +
        ['#646929', '#fff19d', '#9c973e', '#777d29'][i] +
        '" stroke-width="' +
        (i + 1) +
        '" opacity=".67" d="' +
        times(
          66,
          () =>
            'M' +
            Math.floor(random() * 90) +
            ' ' +
            Math.floor(random() * 60) +
            'l' +
            Math.floor(random() * 7) +
            ' -3',
        ) +
        '"/>',
    ) +
    '</pattern>'
  )
}

export function flowerBed(width) {
  return times(Math.floor(width / 22), (i) =>
    group(
      i * 22,
      -i * 6.38,
      (i % 4 === 2 ? use('lavender', 5, 0, 0.7) : '') +
        use('oliveDark', 0, -7, 0.41) +
        use('oliveLight', -4, -13, i % 3 === 0 ? 0.42 : 0.28),
    ),
  )
}
