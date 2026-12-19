import { fragment, shadowFragment, shadowVertex, sunBasis } from './tourLight.js'
import { sub, dot } from './tourCamera.js'
import { stride } from './tourBatch.js'
const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 color;
layout(location=3) in float groupID;
uniform vec3 eye,right,up,forward;
uniform vec4 clip;
out vec3 pos,n;
flat out float g;
out vec4 albedo;
void main(){
 pos=position;n=normal;g=groupID;albedo=color;
 vec3 v=position-eye;
 float z=dot(v,forward);
 gl_Position=vec4(dot(v,right)*clip.x,dot(v,up)*clip.y,clip.z*z+clip.w,z);
}`
export function createGL(canvas, stats) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: false,
  })
  if (!gl) throw Error('WebGL 2 unavailable')
  const programs = []
  function link(vertex, fragment) {
    const program = gl.createProgram()
    programs.push(program)
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const sh = gl.createShader(type)
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      gl.attachShader(program, sh)
      gl.deleteShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh))
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    return program
  }
  let program, depth
  try {
    program = link(vertex, fragment)
    depth = link(shadowVertex, shadowFragment)
  } catch (error) {
    for (const p of programs) gl.deleteProgram(p)
    throw Error('Shader compilation failed · ' + error.message.slice(0, 128))
  }
  let active = program
  const loc = (key) => gl.getUniformLocation(active, key)
  gl.useProgram(program)
  const fbo = gl.createFramebuffer(),
    textures = ['depthMap', 'field', 'noiseMap'].map((name, i) => {
      const tex = gl.createTexture()
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.uniform1i(loc(name), i)
      const set = (p, v) => gl.texParameteri(gl.TEXTURE_2D, p, v)
      if (i === 0) {
        set(gl.TEXTURE_MIN_FILTER, gl.LINEAR)
        set(gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        set(gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
        set(gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL)
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0)
        gl.drawBuffers([gl.NONE])
        gl.readBuffer(gl.NONE)
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      }
      if (i !== 2) {
        set(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      } else {
        let seed = 873
        const data = Uint8Array.from({ length: 256 * 256 }, () => {
          seed = (seed * 16807) % 2147483647
          return seed % 256
        })
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, data)
        gl.generateMipmap(gl.TEXTURE_2D)
      }
      return tex
    })
  let shadowKey, shadowSize
  function lighting(batch, indoor, light, pass, low) {
    const { light: sun, u, v } = sunBasis(batch)
    function setup(p) {
      gl.useProgram(p)
      active = p
      gl.uniform3fv(loc('sun'), sun)
      gl.uniform3fv(loc('axisX'), u)
      gl.uniform3fv(loc('axisY'), v)
      gl.uniform1f(loc('span'), batch.field.span * 1.38)
      gl.uniform1f(loc('cut'), indoor ? 1e6 : batch.cut)
    }
    const size = low ? 1024 : 2048
    if (shadowSize !== size) {
      gl.activeTexture(gl.TEXTURE0)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.DEPTH_COMPONENT24,
        size,
        size,
        0,
        gl.DEPTH_COMPONENT,
        gl.UNSIGNED_INT,
        null,
      )
      shadowSize = size
      shadowKey = null
    }
    if (shadowKey !== indoor) {
      setup(depth)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Shadow framebuffer unavailable')
      gl.viewport(0, 0, size, size)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.enable(gl.POLYGON_OFFSET_FILL)
      gl.polygonOffset(1.4, 2)
      gl.drawElements(gl.TRIANGLES, batch.opaque, gl.UNSIGNED_INT, 0)
      gl.disable(gl.POLYGON_OFFSET_FILL)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      shadowKey = indoor
    }
    setup(program)
    gl.uniform1i(loc('light'), ['day', 'dusk', 'night'].indexOf(light))
    gl.uniform1i(loc('pass'), ['beauty', 'albedo', 'normal', 'light', 'silhouette'].indexOf(pass))
    gl.uniform1i(loc('fast'), low)
    gl.uniform1i(loc('exterior'), batch.exterior)
    gl.uniform1f(loc('story'), batch.story)
    gl.uniform1f(loc('fieldSpan'), batch.field.span)
    gl.uniform1f(loc('ground'), batch.cut - 1.12)
  }
  const v = gl.createBuffer(),
    idx = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, v)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx)
  for (const [i, s, o] of [
    [0, 3, 0],
    [1, 3, 3],
    [2, 4, 6],
    [3, 1, 10],
  ]) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, s, gl.FLOAT, false, stride * 4, o * 4)
  }
  gl.enable(gl.DEPTH_TEST)
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  let last
  return {
    draw(batch, camera, indoor, light, pass, low) {
      if (last !== batch) {
        gl.bufferData(gl.ARRAY_BUFFER, batch.vertices, gl.STATIC_DRAW)
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, batch.indices, gl.STATIC_DRAW)
        shadowKey = null
        const { size, data } = batch.field
        gl.activeTexture(gl.TEXTURE1)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data)
        gl.generateMipmap(gl.TEXTURE_2D)
        if (gl.getError() !== gl.NO_ERROR) throw Error('Unable to allocate tour buffers')
        last = batch
        stats.uploads++
        stats.bytes = batch.vertices.byteLength + batch.indices.byteLength
        stats.uploadBytes += stats.bytes
        stats.triangles = batch.indices.length / 3
      }
      lighting(batch, indoor, light, pass, low)
      stats.gpuBytes = Math.ceil(
        stats.bytes + shadowSize ** 2 * 4 + ((batch.field.data.byteLength + 65536) * 4) / 3,
      )
      const eye = sub(camera.eye, batch.origin),
        { near, far } = camera
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.uniform3fv(loc('eye'), eye)
      for (const k of ['right', 'up', 'forward']) gl.uniform3fv(loc(k), camera[k])
      gl.uniform4f(
        loc('clip'),
        ...camera.lens,
        (far + near) / (far - near),
        (-2 * near * far) / (far - near),
      )
      gl.uniform1f(loc('cut'), indoor ? 1e6 : batch.cut)
      gl.drawElements(gl.TRIANGLES, batch.opaque, gl.UNSIGNED_INT, 0)
      gl.enable(gl.BLEND)
      gl.depthMask(false)
      const z = (r) => dot(sub(r.center, eye), camera.forward)
      for (const r of batch.glass.sort((a, b) => z(b) - z(a)))
        gl.drawElements(gl.TRIANGLES, r.count, gl.UNSIGNED_INT, r.start * 4)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
      stats.drawCalls = 1 + batch.glass.length
      stats.frames++
    },
    dispose(release = false) {
      gl.deleteBuffer(v)
      gl.deleteBuffer(idx)
      gl.deleteProgram(program)
      gl.deleteProgram(depth)
      gl.deleteFramebuffer(fbo)
      for (const tex of textures) gl.deleteTexture(tex)
      stats.gpuBytes = 0
      stats.bytes = 0
      last = null
      if (release) gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
