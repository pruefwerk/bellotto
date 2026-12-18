import { createScene, block, site } from '../src/index.js'
import { performance } from 'node:perf_hooks'
const records = []
for (const detail of ['full', 'overview'])
  for (const n of [1, 25, 100, 400]) {
    const d = site(
      Array.from({ length: n }, (_, i) =>
        block('b' + i, 'rectangle', { x: (i % 20) * 32, y: Math.floor(i / 20) * 22 }),
      ),
    )
    for (let i = 0; i < n * 8; i++) {
      const id = 'a' + i
      d.attachments.push({
        id,
        object: id,
        anchor: {
          element:
            'b' +
            Math.floor(i / 8) +
            '/w0/floor/f' +
            Math.floor((i % 8) / 3) +
            '/room/r' +
            Math.floor((i % 8) / 3) +
            '-' +
            ((i % 8) % 3),
        },
      })
      d.overlays.push({ type: 'marker', attachment: id })
    }
    const samples = []
    for (let k = 0; k < 6; k++) {
      const t0 = performance.now(),
        s = createScene(d),
        t1 = performance.now(),
        out = s.render({ detail }),
        t2 = performance.now()
      if (k) samples.push({ compileMs: t1 - t0, svgMs: t2 - t1, bytes: Buffer.byteLength(out) })
    }
    const median = (k) =>
      +samples
        .map((s) => s[k])
        .sort((a, b) => a - b)[2]
        .toFixed(2)
    records.push({
      detail,
      buildings: n,
      attachments: n * 8,
      compileMs: median('compileMs'),
      svgMs: median('svgMs'),
      bytes: median('bytes'),
      samples,
    })
  }
console.log(
  JSON.stringify({ runtime: process.version, platform: process.platform, records }, null, 2),
)
