// Device and document events are scoped to this canvas. A hidden or zero-area
// viewer owns no animation loop. The next visible frame samples the new DPR.
export function observeSurface(shell, canvas, callbacks) {
  const doc = shell.ownerDocument,
    win = doc.defaultView
  const events = new win.AbortController(),
    signal = events.signal
  let onscreen = true
  const visible = () => !doc.hidden && onscreen && shell.clientWidth > 0 && shell.clientHeight > 0
  function resume() {
    if (visible()) callbacks.redraw()
    else callbacks.cancel()
  }
  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault()
      callbacks.lost()
    },
    { signal },
  )
  canvas.addEventListener('webglcontextrestored', callbacks.restore, { signal })
  doc.addEventListener('visibilitychange', resume, { signal })
  function watchDpr() {
    const resolution = win.matchMedia('(resolution: ' + win.devicePixelRatio + 'dppx)')
    resolution.addEventListener(
      'change',
      () => {
        watchDpr()
        resume()
      },
      { once: true, signal },
    )
  }
  watchDpr()
  const resize = new win.ResizeObserver(resume)
  resize.observe(shell)
  const observer =
    win.IntersectionObserver &&
    new win.IntersectionObserver(([entry]) => {
      if (onscreen !== entry.isIntersecting) {
        onscreen = entry.isIntersecting
        resume()
      }
    })
  observer?.observe(shell)
  return {
    visible,
    close() {
      events.abort()
      resize.disconnect()
      observer?.disconnect()
    },
  }
}
