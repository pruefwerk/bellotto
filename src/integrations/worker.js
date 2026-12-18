// Keep the last successfully projected scene if a replacement fails.
import { createScene } from '../index.js'
import { checkTransfer } from '../engine/input.js'
let current
self.onmessage = ({ data }) => {
  const { id, document, options, reset } = data ?? {}
  try {
    if (reset) {
      current = undefined
      self.postMessage({ id, reset: true })
      return
    }
    const candidate = document === undefined ? current : createScene(checkTransfer(document))
    if (!candidate) throw Error('Send a document before rendering')
    const { w, h, svg, clusters } = candidate.project(options)
    self.postMessage({ id, w, h, svg, clusters })
    current = candidate
  } catch (e) {
    self.postMessage({ id, error: e.message, code: e.code ?? 'RENDER_FAILED' })
  }
}
