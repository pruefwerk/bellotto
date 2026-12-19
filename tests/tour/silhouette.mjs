// Disposable browser proof. The study's triangle data never enters the library.
import { writeFileSync, mkdirSync } from 'node:fs'
import { residence } from '../../examples/spatial.mjs'
import { parts } from '../../src/renderers/furniture.js'
import { roundedBox } from '../../src/tour/profiles.js'
const sofa = Object.values(residence().interiors)[0]
  .levels[0].spaces.flatMap((r) => r.items)
  .find((i) => i.kind === 'sofa')
function model(round) {
  const data = []
  for (const [x, y, z, w, d, h] of parts(sofa.kind)) {
    const size = [w * sofa.width, d * sofa.depth, h * sofa.height]
    const b = roundedBox(size, round ? Math.min(0.105, Math.min(...size) * 0.46) : 0)
    for (const i of b.indices) {
      for (let j = 0; j < 3; j++)
        data.push(
          b.positions[i * 3 + j] +
            [
              sofa.width * (x + w / 2 - 0.5),
              sofa.depth * (y + d / 2 - 0.5),
              sofa.height * (z + h / 2),
            ][j],
        )
      data.push(...b.normals.slice(i * 3, i * 3 + 3))
    }
  }
  return data
}
mkdirSync('dist/tour-review', { recursive: true })
writeFileSync(
  'dist/tour-review/silhouette.html',
  `<!doctype html><meta charset=utf-8><title>Birch sofa</title><style>body{display:grid;grid-template-columns:repeat(3,480px);margin:0;background:#f8f6ef;color:#303933;text-align:center;font:20px system-ui}canvas{display:block}</style><body><script>
const models=${JSON.stringify([model(false), model(true)])}
for (const flat of [false,true])for(const [i,title] of ['Preview boxes','Boxes + MSAA','Rounded + MSAA'].entries()){
 const div=document.createElement('div'),c=document.createElement('canvas')
 document.body.append(div);div.append(c,title); c.width=480;c.height=320
 const gl=c.getContext('webgl2',{antialias:i>0,preserveDrawingBuffer:true}),p=gl.createProgram()
 for(const [type,src] of [[gl.VERTEX_SHADER,'layout(location=0) in vec3 position;layout(location=1) in vec3 normal;out vec3 n;void main(){n=normal;vec3 f=normalize(vec3(-1,-2.8,-.87)),r=normalize(cross(f,vec3(0,0,1))),u=cross(r,f),v=position-vec3(1,2.8,1.27);float d=dot(v,f);gl_Position=vec4(1.7*dot(v,r),2.55*dot(v,u),d-.3,d);}'],[gl.FRAGMENT_SHADER,'in vec3 n; out vec4 color; void main(){color=vec4(vec3(.18,.37,.38)*'+(flat?'0.65':'(.7+.5*dot(normalize(n),normalize(vec3(-.2,.7,1))))')+',1.);}']]){
 const s=gl.createShader(type);gl.shaderSource(s,'#version 300 es\\nprecision highp float;\\n'+src);gl.compileShader(s);gl.attachShader(p,s)}
 gl.linkProgram(p);gl.useProgram(p);gl.enable(gl.DEPTH_TEST)
 const data=new Float32Array(models[+(i===2)])
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW)
 for(const j of [0,1]){gl.enableVertexAttribArray(j);gl.vertexAttribPointer(j,3,gl.FLOAT,false,24,j*12)}
 gl.drawArrays(gl.TRIANGLES,0,data.length/6)
}
</script>`,
)
