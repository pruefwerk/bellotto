import { transform } from './tourPlan.js'
import { sub, cross, unit, extent } from './tourCamera.js'
import { roomContains } from '../engine/regions.js'
import { bounds2 } from '../engine/polygon.js'

// Rasterize contact footprints once in level coordinates. A soft skirt stays
// attached to the feet and baseboards regardless of light direction or zoom.
export function lightField(level, scope, origin, size = 512) {
  const data = new Uint8Array(size * size * 4),
    span = Math.max(...extent(scope.bounds)) * 1.12
  const pixel = span / size
  const xy = (x, y) =>
    sub(transform(scope, [x, y, level.z]), origin)
      .slice(0, 2)
      .map((v) => size / 2 + v / pixel)
  function paint(x, y, w, d, rotation, spread, weight, callback) {
    const [cx, cy] = xy(x, y),
      a = ((rotation + scope.angle) * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a)
    const r = (Math.hypot(w, d) * 0.5 + spread) / pixel
    for (let j = Math.max(0, Math.floor(cy - r)); j < Math.min(cy + r, size); j++)
      for (let i = Math.max(0, Math.floor(cx - r)); i < Math.min(cx + r, size); i++) {
        const dx = (i + 0.5 - cx) * pixel,
          dy = (j + 0.5 - cy) * pixel
        const u = c * dx + s * dy,
          v = c * dy - s * dx
        const h = Math.max(0, Math.abs(u) - w * 0.5),
          k = Math.max(0, Math.abs(v) - d * 0.5)
        const t = (h * h + k * k) / (spread * spread)
        if (t < 1) {
          const id = 4 * (i + j * size)
          if (callback) callback(id, u, v, t)
          else data[id] = Math.max(data[id], weight * (1 - t) ** 3)
        }
      }
  }
  if (level)
    for (const r of level.spaces) {
      const [x, y, w, d] = bounds2(r.polygon)
      if (r.kind !== 'balcony') {
        const cx = x + w / 2,
          cy = y + d / 2
        const lamp = r.items.find((i) => i.kind === 'light')
        const irregular =
          r.polygon.length !== 4 ||
          r.holes?.length ||
          r.polygon.some(([a, b]) => (a !== x && a !== x + w) || (b !== y && b !== y + d))
        paint(cx, cy, w, d, 0, 0.001, 0, (id, u, v) => {
          if (irregular && !roomContains(r, [cx + u, cy + v])) return
          const dx = lamp ? cx + u - lamp.x : u,
            dy = lamp ? cy + v - lamp.y : v
          const edge = Math.min(w * 0.5 - Math.abs(u), d * 0.5 - Math.abs(v))
          data[id + 1] = Math.max(0, 255 * (1 - edge / 0.45))
          data[id + 2] = 230 / (1 + 0.53 * (dx * dx + dy * dy))
        })
      }
      for (const i of r.items)
        if (i.z < 0.24 && !['rug', 'mat'].includes(i.kind)) {
          const raised = ['chair', 'table', 'desk', 'coffeeTable'].includes(i.kind)
          paint(i.x, i.y, i.width, i.depth, i.rotation, 0.42, raised ? 65 : 120)
          if (!raised) paint(i.x, i.y, i.width * 0.96, i.depth * 0.96, i.rotation, 0.13, 182)
        }
    }
  if (level)
    for (const o of level.openings)
      if (['window', 'balconyDoor'].includes(o.kind)) {
        paint(
          (o.start[0] + o.end[0]) / 2,
          (o.start[1] + o.end[1]) / 2,
          0.25,
          0.25,
          0,
          3.8,
          0,
          (id, u, v, t) => {
            data[id + 3] = Math.max(data[id + 3], 255 * (1 - t) ** 3)
          },
        )
      }
  return { data, size, span }
}
export function sunBasis(batch) {
  const a = (batch.angle * Math.PI) / 180
  const light = unit([
    0.43 * Math.cos(a) - Math.sin(a),
    Math.cos(a) + 0.43 * Math.sin(a),
    batch.exterior ? 1.32 : 0.58,
  ])
  const u = unit(cross([0, 0, 1], light)),
    v = cross(light, u)
  return { light, u, v }
}
export const shadowVertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=3) in float groupID;
uniform vec3 sun,axisX,axisY;
uniform float span;
out float z;
flat out float g;
void main(){
 z=position.z;g=groupID;
 gl_Position=vec4(vec3(dot(position,axisX),dot(position,axisY),-dot(position,sun))*2./span,1.);
}`
export const shadowFragment = `#version 300 es
precision highp float;
in float z;flat in float g;
uniform float cut;
void main(){if((g==1.&&z>cut)||((g==2.||g==5.)&&cut<1000.)||(g==6.&&cut>1000.))discard;}`
export const fragment = `#version 300 es
precision highp float;
in vec3 pos,n;
flat in float g;
in vec4 albedo;
uniform vec3 eye,sun,axisX,axisY;
uniform float cut,span,fieldSpan,ground,story;
uniform int light,pass;
uniform bool fast,exterior;
uniform highp sampler2DShadow depthMap;
uniform sampler2D field,noiseMap;
out vec4 pixel;
float shadow(vec3 N){
 vec3 p=pos+N*(fast?.022:.012);
 vec3 q=vec3(dot(p,axisX),dot(p,axisY),-dot(p,sun)-.009)/span+.5;
 if(any(greaterThan(abs(q-.5),vec3(.49))))return 1.;
 float s=texture(depthMap,q);
 if(fast)return s;
 float r=1.35/float(textureSize(depthMap,0).x);
 return .2*(s+texture(depthMap,q+vec3(r,.4*r,0))+texture(depthMap,q+vec3(-r,-.4*r,0))+texture(depthMap,q+vec3(-.4*r,r,0))+texture(depthMap,q+vec3(.4*r,-r,0)));
}
float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
void main(){
 if((g==1.&&pos.z>cut)||((g==2.||g==5.)&&cut<1000.)||(g==6.&&cut>1000.))discard;
 vec3 N=normalize(n),V=normalize(eye-pos);
 if(dot(N,V)<0.)N=-N;
 int m=int(round(albedo.w));
 vec3 base=pow(albedo.rgb,vec3(2.2));
 float h=pos.z-ground;
 bool ceiling=g==2.;
 if(ceiling)base=vec3(.90,.86,.75);
 vec2 uv=abs(N.z)>.65?pos.xy:vec2(abs(N.x)>.7?pos.y:pos.x,pos.z);
 float grain=texture(noiseMap,uv*1.35).r-.5;
 float rough=.82;
 if((m==0||m==1)&&!ceiling){
 vec2 pl=uv;
 if(abs(N.z)>.85&&abs(h)<.01){
 float row=floor(pl.y/.17);
 vec2 cells=vec2(pl.x/1.76+hash(vec2(row,7.)),pl.y/.17);
 vec2 seam=min(fract(cells),1.-fract(cells))*vec2(1.76,.17);
 float fw=max(.0005,length(fwidth(uv)));
 base*=mix(.65,1.,smoothstep(.0,.0018+fw,min(seam.x,seam.y)));
 base*=.87+.22*hash(floor(cells));pl.x+=row;
 }
 float w=texture(noiseMap,pl*vec2(.031,.37)).r-.5;
 float ring=texture(noiseMap,pl*vec2(.055,1.3)+w*.03).r-.5;
 base*=1.+w*.24+ring*.18+grain*.07;rough=.53;
 }else if(m==12||m==13||m==14){
 float thread=texture(noiseMap,uv*2.7).r-.5;
 base*=1.+grain*.16+thread*.2;
 rough=m==12?.49:.88;
 }else if(m==9||m==17||m==16||m==15)rough=.26;
 else if(m==4||m==8)base*=.92+grain*.19+texture(noiseMap,uv*.018).r*.16;
 else base*=1.+.055*grain;
 vec4 fieldValue=texture(field,pos.xy/fieldSpan+.5);
 float floorContact=1.-fieldValue.r*(1.-smoothstep(.0,.39,max(0.,h)));
 float edges=(1.-.24*fieldValue.g)*(1.-.29*exp(-abs(h)*5.)*(1.-abs(N.z)));
 float ao=exterior?1.:floorContact*edges;
 vec3 fill=light==0?vec3(.73,.77,.8):light==1?vec3(.23,.29,.46):vec3(.052,.09,.16);
 float sky=.77+.34*N.z+.1*dot(sun,N);
 if(!exterior&&cut>1000.)sky*=.69+.66*fieldValue.a;
 vec3 ambient=fill*sky+vec3(.18,.115,.065)*(.5-.5*N.z)*(light==0?1.:.28);
 vec3 direct=light==0?vec3(1.72,1.46,1.1):light==1?vec3(1.18,.52,.2):vec3(.05,.085,.16);
 float visibility=shadow(N);
 float diffuse=max(0.,dot(N,sun))*visibility;
 float gleam=pow(max(0.,dot(N,normalize(V+sun))),mix(110.,7.,rough))*visibility;
 float rim=pow(1.-max(0.,dot(N,V)),4.);
 float local=exterior?0.:fieldValue.b/(.32+.25*(story-h-.28)*(story-h-.28));
 vec3 lamp=vec3(1.,.552,.212)*local*(light==0?.09:light==1?.7:1.04);
 // Soft reflected window light rounds the profiles even outside the sun patch.
 float bounce=max(0.,dot(N,normalize(vec3(-.6,.7,.42))));
 vec3 irradiance=ambient+direct*diffuse+lamp+fill*bounce*.22;
 if(g==4.){
   float edge=pow(1.-abs(dot(N,V)),2.);
   irradiance*=.88+.12*N.z;
   irradiance+=fill*(.1+.31*edge);
 }
 vec3 lit=base*irradiance*ao+(.015+.13*(1.-rough))*direct*gleam+rim*fill*(m==13?.19:.06);
 if(m==8)lit*=.8+grain*.14+.05*sin(uv.y*3.);
 if(m==11){
 lit*=.79+.045*grain;
 }
 if(m==6){
 float wave=sin(uv.x*9.+uv.y*13.+3.*sin(uv.y*2.))+sin(uv.y*9.+uv.x*7.);
 lit=vec3(.014,.225,.245)*(.95+.065*wave+.22*grain)*(ambient+direct*diffuse);
 lit+=.12*pow(max(0.,wave*.5),7.);
 }
 if(m==7){
 vec3 env=reflect(-V,N);
 vec3 tint=mix(vec3(.12,.22,.21),vec3(.55,.79,.92),smoothstep(-.1,.4,env.z));
 lit=mix(lit,tint*(light==0?1.:.28),.53+.35*rim);
 if(exterior&&light!=0)lit+=vec3(.8,.36,.065)*(.66+.055*pos.z/story);
 }
 if(pass==1)lit=base;
 if(pass==2){pixel=vec4(N*.5+.5,1.);return;}
 if(pass==3)lit=irradiance*ao*.55;
 if(pass==4){if(g!=4.)discard;lit=vec3(.025);}
 if(pass==0||pass==3)lit=lit*(1.+lit*.18)/(1.+lit*.62);
 pixel=vec4(pow(max(vec3(.0),lit),vec3(1./2.2)),m==7?min(.92,(exterior&&light!=0?.44:.18)+rim*.58):1.);
}`
