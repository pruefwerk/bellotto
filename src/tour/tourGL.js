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
const fragment = `#version 300 es
precision highp float;
in vec3 pos,n;
flat in float g;
in vec4 albedo;
uniform vec3 eye;
uniform float cut;
out vec4 pixel;
void main(){
 if((g==1.&&pos.z>cut)||(g==2.&&cut<1000.))discard;
 vec3 N=normalize(n); if(dot(N,eye-pos)<0.)N=-N;
 float L=0.73+.36*dot(N,normalize(vec3(.5,.4,1)));
 pixel=vec4(albedo.rgb*L,albedo.w==7.? .25:1.);
}`
export function createGL(canvas, stats) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: false,
  })
  if (!gl) throw Error('WebGL 2 unavailable')
  const program = gl.createProgram()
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
  gl.useProgram(program)
  const loc = (key) => gl.getUniformLocation(program, key)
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
    draw(batch, camera, indoor) {
      if (last !== batch) {
        gl.bufferData(gl.ARRAY_BUFFER, batch.vertices, gl.STATIC_DRAW)
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, batch.indices, gl.STATIC_DRAW)
        last = batch
        stats.uploads++
        stats.bytes = batch.vertices.byteLength + batch.indices.byteLength
        stats.uploadBytes += stats.bytes
        stats.triangles = batch.indices.length / 3
      }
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
    dispose() {
      gl.deleteBuffer(v)
      gl.deleteBuffer(idx)
      gl.deleteProgram(program)
      stats.bytes = 0
    },
  }
}
