import { rect2 } from './polygon.js'
import { landing } from './slabs.js'

// The landing at the front stays on the slab. The return flight finishes
// flush with the next landing. No flight is built above the last stop.
export function coreParts(core, index, height, emit, emitRail = () => {}) {
  const { width: w, depth: d, x, y } = core
  const piece = (a, b, u, v, z, h, color, role) =>
    emit(rect2(x + a, y + b, u, v), z, h, color, role)
  const steel = '#49657d',
    trim = '#93aabd',
    wood = '#dbb387'
  if (core.kind !== 'stair') {
    const t = Math.min(0.12, w * 0.15, d * 0.15)
    const wall = core.kind === 'lift' ? '#9db8cd' : '#88aba8'
    piece(0, 0, t, d, 0, height, wall, 'jamb')
    piece(w - t, 0, t, d, 0, height, wall, 'jamb')
    piece(t, d - t, w - 2 * t, t, 0, height, wall, 'back')
    if (core.kind === 'shaft') {
      piece(t, 0, w - 2 * t, t, 0, height, wall, 'jamb')
    } else {
      const h = Math.min(height * 0.9, 2.18),
        gap = (w - 2 * t) * 0.018
      for (const a of [t, w / 2 + gap / 2])
        piece(a, 0, (w - 2 * t - gap) / 2, t, 0, h, '#bed1dc', 'door')
      piece(t, 0, w - 2 * t, t, h, height - h, steel, 'lintel')
      piece(w * 0.35, -t * 0.04, w * 0.3, t * 0.15, h * 0.89, h * 0.035, steel, 'indicator')
    }
    return
  }
  const L = landing(core),
    run = d - 2 * L,
    gap = Math.min(w * 0.06, 0.15),
    span = (w - gap) / 2
  piece(0, 0, w, L, -0.06, 0.08, '#b4c6d5', 'landing')
  if (core.flight === 'straight') {
    if (index === core.to) return
    const n = Math.ceil(height / 0.18),
      rise = height / n,
      tread = (d - L) / n
    for (let i = 0; i < n; i++) {
      const y = d - (i + 1) * tread,
        z = i * rise
      piece(0, y, w, tread, z, rise * 0.78, trim, 'riser')
      piece(0, y, w, tread, z + rise * 0.78, rise * 0.22, wood, 'tread')
      for (const a of [0, w * 0.96]) {
        if (!(i % 2)) piece(a, y, w * 0.04, tread * 0.25, z + rise, 0.85, steel, 'post')
        piece(a, y, w * 0.04, tread, z + rise + 0.85, 0.06, wood, 'rail')
      }
    }
    return
  }
  if (index === core.to) {
    // Protect the open edge, leaving the arriving flight accessible.
    const rail = Math.min(0.055, w * 0.05, L * 0.1)
    for (const a of [0, span / 2, span - rail])
      piece(a, L - rail, rail, rail, 0.02, 0.9, steel, 'post')
    piece(0, L - rail, span, rail, 0.92, 0.07, wood, 'rail')
    return
  }
  const n = Math.ceil(height / 0.36),
    rise = height / (2 * n),
    tread = run / n
  const thickness = Math.min(0.055, rise * 0.4)
  piece(0, d - L, w, L, height / 2 - 0.14, 0.14, '#b4c6d5', 'turn')
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < n; i++) {
      const a = j ? span + gap : 0,
        b = L + (j ? n - 1 - i : i) * tread
      const top = (j * n + i + 1) * rise
      piece(a, b, span, tread, top - rise, rise - thickness, trim, 'riser')
      piece(a, b, span, tread, top - thickness, thickness, wood, 'tread')
      const s = Math.min(0.04, span * 0.07, tread * 0.45)
      const u = x + (j ? a : span - s),
        v = y + b + tread * 0.5
      if (i % 2 === 0 || i === n - 1) piece(u - x, v - y - s * 0.5, s, s, top, 0.83, steel, 'post')
      if (i === 0) {
        const end = v + (j ? -1 : 1) * (n - 1) * tread
        const low = top + 0.83,
          high = low + (n - 1) * rise
        emitRail(
          [
            [u, v, low],
            [u + s, v, low],
            [u + s, end, high],
            [u, end, high],
          ],
          wood,
        )
        for (const r of [u, u + s])
          emitRail(
            [
              [r, v, low],
              [r, end, high],
              [r, end, high - 0.065],
              [r, v, low - 0.065],
            ],
            steel,
          )
      }
    }
}
