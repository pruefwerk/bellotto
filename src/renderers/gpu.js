// Optional raster backdrop. Architecture/overlays and export stay SVG.
// This backend is deliberately not a replacement SVG tessellator or 3D renderer.
// The browser may mask a driver name, even in the debug extension.
// Only opt into automatic acceleration for a plausible model string.
// A reported model is a hint, never a hardware performance measurement.
export function softwareRenderer(name) {
  if (typeof name !== 'string') return null
  if (
    /swiftshader|llvmpipe|softpipe|software|lavapipe|basic render|swrast|virtualbox|virgl|vmware|warp\b/i.test(
      name,
    )
  )
    return true
  if (
    /\b(?:nvidia|geforce|quadro|intel|amd|radeon|apple [ma]|adreno|mali|powervr|xclipse|videocore|nouveau|tegra)[^,)]*\d/i.test(
      name,
    )
  )
    return false
  return null
}
const ns = 'http://www.w3.org/2000/svg'
export function gpuBackdrop(
  svg,
  base,
  projection,
  { automatic = false, allowSoftware = false, maxTexture = 4096 } = {},
  report = () => {},
) {
  const doc = svg.ownerDocument,
    win = doc.defaultView
  const canvas = doc.createElement('canvas'),
    foreign = doc.createElementNS(ns, 'foreignObject')
  let gl,
    program,
    texture,
    buffer,
    url,
    image,
    closed = false,
    ready = false,
    suspended = false,
    uploads = 0,
    observer,
    display = 'vector'
  let renderer = 'unknown',
    software = null
  const showNative = () => {
    base.removeAttribute('opacity')
    foreign.setAttribute('visibility', 'hidden')
    display = 'vector'
  }
  const status = (state, reason) =>
    report({
      backend: state === 'ready' ? 'webgl2' : 'svg',
      state,
      reason,
      renderer,
      software,
      uploads,
      display,
    })
  const stop = (reason, notify = true) => {
    if (closed) return
    closed = true
    ready = false
    showNative()
    svg.removeEventListener('focusin', focus)
    svg.removeEventListener('focusout', blur)
    canvas.removeEventListener('webglcontextlost', lost)
    observer?.disconnect()
    foreign.remove()
    if (url) {
      win.URL.revokeObjectURL(url)
      url = null
    }
    if (image) {
      image.onload = image.onerror = null
      image.src = ''
    }
    if (gl) {
      if (texture) gl.deleteTexture(texture)
      if (buffer) gl.deleteBuffer(buffer)
      if (program) gl.deleteProgram(program)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
    if (notify) status('fallback', reason)
  }
  const refresh = () => {
    if (closed || !ready) return
    const m = svg.getScreenCTM?.(),
      pixels = m
        ? Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d)) * (win.devicePixelRatio || 1)
        : Infinity
    const resolution = Math.min(canvas.width / projection.w, canvas.height / projection.h)
    // Restore exact vectors whenever the texture would be noticeably enlarged.
    if (!suspended && !base.contains(doc.activeElement) && pixels <= resolution * 1.25) {
      base.setAttribute('opacity', '0')
      foreign.setAttribute('visibility', 'visible')
      display = 'raster'
    } else showNative()
    status('ready', display === 'vector' ? 'Vector detail or active interaction' : undefined)
  }
  const focus = refresh
  const blur = () => win.queueMicrotask(refresh)
  const lost = (e) => {
    e.preventDefault()
    stop('WebGL context lost')
  }
  try {
    gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
      failIfMajorPerformanceCaveat: !allowSoftware,
    })
    if (!gl) {
      stop('WebGL2 unavailable or browser reports a major performance caveat')
      return { destroy: () => {} }
    }
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    if (info) {
      renderer = gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
      software = softwareRenderer(renderer)
    }
    if (automatic && software !== false) {
      stop(
        software
          ? 'Automatic mode declined software rendering'
          : 'Automatic mode could not identify the renderer',
      )
      return { destroy: () => {} }
    }
    if (software && !allowSoftware) {
      stop('Software WebGL renderer')
      return { destroy: () => {} }
    }
    if (!Number.isFinite(maxTexture) || maxTexture < 64) throw new Error('Invalid texture limit')
    const cap = Math.min(
        maxTexture,
        gl.getParameter(gl.MAX_TEXTURE_SIZE),
        ...gl.getParameter(gl.MAX_VIEWPORT_DIMS),
      ),
      w = projection.w,
      h = projection.h
    const scale = Math.min(
      win.devicePixelRatio || 1,
      2,
      cap / w,
      cap / h,
      Math.sqrt(8_388_608 / (w * h)),
    )
    canvas.width = Math.max(1, Math.floor(w * scale))
    canvas.height = Math.max(1, Math.floor(h * scale))
    foreign.setAttribute('width', String(w))
    foreign.setAttribute('height', String(h))
    foreign.setAttribute('pointer-events', 'none')
    foreign.setAttribute('aria-hidden', 'true')
    foreign.setAttribute('visibility', 'hidden')
    canvas.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none'
    foreign.append(canvas)
    svg.insertBefore(foreign, base)
    const shader = (type, source) => {
      const s = gl.createShader(type)
      gl.shaderSource(s, source)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const error = gl.getShaderInfoLog(s)
        gl.deleteShader(s)
        throw new Error(error)
      }
      return s
    }
    const vs = shader(
      gl.VERTEX_SHADER,
      `#version 300 es
in vec2 p;out vec2 uv;void main(){uv=p;gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);}`,
    )
    const fs = shader(
      gl.FRAGMENT_SHADER,
      `#version 300 es
precision mediump float;in vec2 uv;uniform sampler2D tex;out vec4 color;void main(){color=texture(tex,uv);}`,
    )
    program = gl.createProgram()
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program))
    buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
    gl.useProgram(program)
    const p = gl.getAttribLocation(program, 'p')
    gl.enableVertexAttribArray(p)
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
    texture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.uniform1i(gl.getUniformLocation(program, 'tex'), 0)
    svg.addEventListener('focusin', focus)
    svg.addEventListener('focusout', blur)
    canvas.addEventListener('webglcontextlost', lost)
    if (win.ResizeObserver) {
      observer = new win.ResizeObserver(refresh)
      observer.observe(svg)
    }
    const markup =
      projection.layers.head.replace(
        /width="[^"]+" height="[^"]+"/,
        `width="${canvas.width}" height="${canvas.height}"`,
      ) +
      projection.layers.base +
      '</svg>'
    url = win.URL.createObjectURL(new win.Blob([markup], { type: 'image/svg+xml;charset=utf-8' }))
    image = new win.Image()
    image.onerror = () => stop('SVG rasterization failed')
    image.onload = () => {
      if (closed) return
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        if (gl.getError() !== gl.NO_ERROR || gl.isContextLost())
          throw new Error('WebGL upload/draw failed')
        uploads++
        ready = true
        win.URL.revokeObjectURL(url)
        url = null
        refresh()
      } catch (e) {
        stop(e.message)
      }
    }
    status('loading')
    image.src = url
  } catch (e) {
    stop(e.message)
  }
  return {
    destroy: () => stop('Disposed', false),
    refresh,
    suspend(value) {
      suspended = value
      refresh()
    },
  }
}
