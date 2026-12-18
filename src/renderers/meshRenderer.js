// Optional direct geometry backend. No SVG rasterization, no opaque painter sort.
import { meshCamera, sortTranslucent } from '../engine/mesh.js'
import { softwareRenderer } from './gpu.js'
import { check } from '../engine/geometry.js'

export function createMeshRenderer(
  canvas,
  { automatic = false, allowSoftware = false, maxPixels = 4_194_304 } = {},
  onLoss = () => {},
) {
  check(
    Number.isSafeInteger(maxPixels) && maxPixels >= 4096 && maxPixels <= 16_777_216,
    'Invalid GPU pixel budget',
  )
  let gl,
    program,
    opaqueBuffer,
    transparentBuffer,
    vao,
    dead = false,
    mesh,
    sorted,
    lastAngle
  let renderer = 'unknown',
    software = null,
    draws = 0,
    meshUploads = 0,
    transparentUploads = 0,
    bytesUploaded = 0,
    rangeUploads = 0,
    bytesCopied = 0,
    bufferMigrations = 0
  const lost = (e) => {
    e.preventDefault()
    dispose(false)
    onLoss('WebGL context lost')
  }
  function dispose(releaseContext = true) {
    if (dead) return
    dead = true
    canvas.removeEventListener('webglcontextlost', lost)
    if (gl) {
      if (opaqueBuffer) gl.deleteBuffer(opaqueBuffer)
      if (transparentBuffer) gl.deleteBuffer(transparentBuffer)
      if (vao) gl.deleteVertexArray(vao)
      if (program) gl.deleteProgram(program)
      if (releaseContext && !gl.isContextLost())
        gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
    mesh = sorted = null
  }
  const fail = (reason) => {
    dispose()
    throw Error(reason)
  }
  function shader(type, source) {
    const shader = gl.createShader(type)
    if (!shader) throw Error('Shader allocation failed')
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const error = gl.getShaderInfoLog(shader)
      gl.deleteShader(shader)
      throw Error(error)
    }
    return shader
  }
  let position, color, cs, mid, factors
  try {
    gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: true,
      preserveDrawingBuffer: false,
      failIfMajorPerformanceCaveat: !allowSoftware,
    })
    if (!gl) fail('WebGL2 unavailable or major performance caveat')
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    if (info) {
      renderer = gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
      software = softwareRenderer(renderer)
    }
    if (automatic && software !== false)
      fail(
        software
          ? 'Automatic mode declined software rendering'
          : 'Automatic mode could not identify the renderer',
      )
    if (software && !allowSoftware) fail('Software WebGL renderer')
    let vs, fs
    try {
      vs = shader(
        gl.VERTEX_SHADER,
        `#version 300 es
precision highp float;
in vec3 position;in vec4 color;
uniform vec2 cs;uniform vec3 mid;uniform vec3 factors;
out vec4 paint;
void main(){float x=cs.x*position.x-cs.y*position.y;float y=cs.y*position.x+cs.x*position.y;
vec3 p=vec3((x-y)*0.8660254037844386,(x+y)*0.5-position.z,x+y+position.z);
gl_Position=vec4((p-mid)*factors*vec3(1.,-1.,-1.),1.);paint=color;}`,
      )
      fs = shader(
        gl.FRAGMENT_SHADER,
        `#version 300 es
precision highp float;in vec4 paint;out vec4 outColor;void main(){outColor=paint;}`,
      )
      program = gl.createProgram()
      if (!program) throw Error('Program allocation failed')
      gl.attachShader(program, vs)
      gl.attachShader(program, fs)
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw Error(gl.getProgramInfoLog(program))
    } finally {
      if (vs) gl.deleteShader(vs)
      if (fs) gl.deleteShader(fs)
    }
    opaqueBuffer = gl.createBuffer()
    transparentBuffer = gl.createBuffer()
    vao = gl.createVertexArray()
    if (!opaqueBuffer || !transparentBuffer || !vao) throw Error('Buffer allocation failed')
    position = gl.getAttribLocation(program, 'position')
    color = gl.getAttribLocation(program, 'color')
    cs = gl.getUniformLocation(program, 'cs')
    mid = gl.getUniformLocation(program, 'mid')
    factors = gl.getUniformLocation(program, 'factors')
    gl.useProgram(program)
    gl.bindVertexArray(vao)
    gl.enableVertexAttribArray(position)
    gl.enableVertexAttribArray(color)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.enable(gl.CULL_FACE)
    gl.frontFace(gl.CW)
    gl.cullFace(gl.BACK)
    canvas.addEventListener('webglcontextlost', lost)
  } catch (e) {
    dispose()
    throw e
  }
  function bind(buffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 28, 0)
    gl.vertexAttribPointer(color, 4, gl.FLOAT, false, 28, 12)
  }
  // Keep one draw call for the whole site. A layout change copies contiguous
  // retained spans inside WebGL, preserving submission order and depth ties.
  function uploadOpaque(next) {
    const before = mesh?.chunks,
      after = next.chunks
    const related = before && after && mesh.variant === next.variant
    const oldOffsets = new Map()
    if (related) {
      let offset = 0
      for (const chunk of before) {
        oldOffsets.set(chunk, offset)
        offset += chunk.opaque.byteLength
      }
    }
    if (!related || !after.some((p) => oldOffsets.has(p))) {
      gl.bindBuffer(gl.ARRAY_BUFFER, opaqueBuffer)
      gl.bufferData(gl.ARRAY_BUFFER, next.opaque, gl.STATIC_DRAW)
      bytesUploaded += next.opaque.byteLength
      meshUploads++
      return
    }
    const relayout =
      after.length !== before.length ||
      after.some(
        (p, i) => p.opaque.byteLength !== before[i].opaque.byteLength || p.id !== before[i].id,
      )
    const dest = relayout ? gl.createBuffer() : opaqueBuffer
    if (!dest) throw Error('Geometry buffer allocation failed')
    let from = 0,
      to = 0,
      copy = 0
    function flush() {
      if (!copy) return
      gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.ARRAY_BUFFER, from - copy, to - copy, copy)
      bytesCopied += copy
      copy = 0
    }
    try {
      gl.bindBuffer(gl.ARRAY_BUFFER, dest)
      if (relayout) {
        gl.bufferData(gl.ARRAY_BUFFER, (next.opaqueCount ?? next.vertexCount) * 28, gl.DYNAMIC_DRAW)
        gl.bindBuffer(gl.COPY_READ_BUFFER, opaqueBuffer)
      }
      for (const p of after) {
        const n = p.opaque.byteLength
        if (!n) continue
        const src = oldOffsets.get(p)
        if (src !== undefined) {
          if (relayout) {
            if (src !== from) flush()
            from = src + n
            copy += n
          }
        } else {
          flush()
          gl.bufferSubData(gl.ARRAY_BUFFER, to, p.opaque)
          bytesUploaded += n
          rangeUploads++
        }
        to += n
      }
      flush()
      if (relayout) {
        gl.bindBuffer(gl.COPY_READ_BUFFER, null)
        if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR)
          throw Error('Geometry buffer migration failed')
        gl.deleteBuffer(opaqueBuffer)
        opaqueBuffer = dest
        bufferMigrations++
      }
    } catch (e) {
      if (relayout) gl.deleteBuffer(dest)
      throw e
    }
  }
  function draw(
    next,
    {
      rotation = 0,
      width = canvas.clientWidth || 800,
      height = canvas.clientHeight || 600,
      dpr = canvas.ownerDocument?.defaultView?.devicePixelRatio || 1,
    } = {},
  ) {
    check(!dead, 'GPU renderer disposed')
    check(
      [rotation, width, height, dpr].every(Number.isFinite) && width > 0 && height > 0 && dpr > 0,
      'Invalid drawing dimensions',
    )
    const limits = gl.getParameter(gl.MAX_VIEWPORT_DIMS),
      renderCap = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)
    const scale = Math.min(
      dpr,
      2,
      Math.sqrt(maxPixels / (width * height)),
      limits[0] / width,
      limits[1] / height,
      renderCap / width,
      renderCap / height,
    )
    const w = Math.max(1, Math.floor(width * scale)),
      h = Math.max(1, Math.floor(height * scale))
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h
    const camera = meshCamera(next, rotation, w, h),
      angle = rotation % 360
    gl.useProgram(program)
    gl.bindVertexArray(vao)
    if (next !== mesh) {
      uploadOpaque(next)
      if (!mesh || next.transparent !== mesh.transparent || next.centers !== mesh.centers) {
        sorted = new Float32Array(next.transparent.length)
        lastAngle = undefined
      }
      mesh = next
    }
    if (next.transparent.length && lastAngle !== angle) {
      sortTranslucent(next, camera, sorted)
      gl.bindBuffer(gl.ARRAY_BUFFER, transparentBuffer)
      gl.bufferData(gl.ARRAY_BUFFER, sorted, gl.DYNAMIC_DRAW)
      transparentUploads++
      bytesUploaded += sorted.byteLength
    }
    lastAngle = angle
    gl.viewport(0, 0, w, h)
    gl.clearColor(0.984, 0.988, 0.996, 1)
    gl.depthMask(true)
    gl.clearDepth(1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.uniform2fv(cs, camera.cs)
    gl.uniform3fv(mid, camera.mid)
    gl.uniform3fv(factors, camera.factors)
    gl.disable(gl.BLEND)
    bind(opaqueBuffer)
    gl.drawArrays(
      gl.TRIANGLES,
      0,
      next.chunks ? (next.opaqueCount ?? next.vertexCount) : next.opaque.length / 7,
    )
    if (next.transparent.length) {
      // Approximate alpha ordering; opaque geometry still occludes glass correctly.
      gl.enable(gl.BLEND)
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.depthMask(false)
      bind(transparentBuffer)
      gl.drawArrays(gl.TRIANGLES, 0, next.transparent.length / 7)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    }
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR)
      throw Error('WebGL geometry draw failed')
    draws++
    return camera
  }
  return {
    draw,
    dispose,
    stats: () => ({
      renderer,
      software,
      draws,
      meshUploads,
      transparentUploads,
      bytesUploaded,
      rangeUploads,
      bytesCopied,
      bufferMigrations,
      pixels: canvas.width * canvas.height,
    }),
  }
}
