export function tint(color, style) {
  const [r, g, b] = color
    .slice(1)
    .match(/../g)
    .map((h) => parseInt(h, 16))
  const t = (r * 0.28 + g * 0.6 + b * 0.12) / 255
  const ramp = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
  const rgb =
    style === 'graphite'
      ? ramp([16, 20, 25], [255, 255, 255], t ** 1.5)
      : style === 'blueprint'
        ? ramp([11, 43, 82], [227, 247, 255], (1 - t) ** 0.65)
        : g > r + 6 && g > b
          ? ramp([41, 68, 52], [208, 225, 182], t)
          : ramp([73, 44, 41], [255, 248, 230], t ** 1.45)
  return '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('')
}
