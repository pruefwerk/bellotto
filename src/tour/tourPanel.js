import { outline } from '../engine/apartment.js'
import { plate } from '../engine/layout.js'
import { bounds2, edges, rect2, spin } from '../engine/polygon.js'
import { holesOf } from '../engine/regions.js'
import { isClosed } from './tourPaths.js'
import { levelOf, transform } from './tourPlan.js'
import { escape } from '../engine/model.js'

const css = `
*{box-sizing:border-box}
.frame{position:relative;width:100%;height:100%;min-height:260px;overflow:hidden;color:#163f38;background:radial-gradient(ellipse at 48% 38%,#fffcf2,#e3ded0);font:500 14px/1.3 system-ui,sans-serif;isolation:isolate;--pad:clamp(8px,2.5cqw,38px);--head:84px;--foot:88px}
canvas,.pins,.map{position:absolute;inset:0;width:100%;height:100%}
canvas{touch-action:none;cursor:grab}canvas:active{cursor:grabbing}
[hidden]{display:none!important}.pins{pointer-events:none}
button,select,::slotted(select){cursor:pointer;box-sizing:border-box;background:#fffdf6;color:#183d37;border:1px solid #203f371c;font:inherit;border-radius:8px;min-height:40px;padding:0 12px;max-width:100%;min-width:0;white-space:nowrap}
button{flex:none}button:disabled,select:disabled{opacity:.55;cursor:default}
button:hover,select:hover{background:#edf1e9}button[aria-pressed=true],.primary{background:#153f35;color:white}
button:focus-visible,select:focus-visible,canvas:focus-visible,::slotted(:focus-visible){outline:3px solid #d17e43;outline-offset:-3px}
.bar{position:absolute;left:var(--pad);right:var(--pad);display:flex;align-items:center;gap:8px;pointer-events:none}
.bar>*,::slotted(select){pointer-events:auto}.top{top:18px}.bottom{bottom:19px;justify-content:center}
.brand,.tray{display:flex;align-items:center;background:#fffcf5f5;padding:5px;border-radius:12px;box-shadow:0 3px 20px #24220b12;gap:3px;max-width:100%;min-width:0}
.brand{padding:7px 14px;gap:13px;margin-right:auto}
.brand b{font:600 25px Georgia,serif;letter-spacing:-1px}.brand span{border-left:1px solid #cec8b9;padding-left:13px;max-width:23cqw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tray button,.tray select{border:0;background-color:transparent}.tray button:hover{background:#e8e7dc}.tray button[aria-pressed=true],.tray .primary{background:#163f38}
.lights,.brand b{flex:none}.switch,.objects,::slotted(select){max-width:clamp(130px,15cqw,230px);text-overflow:ellipsis}
.rooms{max-width:32cqw}.prev,.next,.back{font-size:21px;padding:0;width:40px}
.zoom{position:absolute;right:var(--pad);bottom:var(--foot);flex-direction:column}.zoom button{font-size:21px;width:40px;padding:0}
.stride{position:absolute;bottom:var(--foot);left:max(50%,var(--pad) + 175px);transform:translateX(-50%)}
.stride button{font-size:21px;width:44px;padding:0;touch-action:manipulation}
.pin{pointer-events:auto;max-width:206px;position:absolute;transform:translate(-50%,-50%);border-radius:24px;padding:0 12px;min-height:34px;background:#fffcf5f5;box-shadow:0 3px 14px #20251830;overflow:hidden;text-overflow:ellipsis;font-size:13px}
.pin::before{content:'';display:inline-block;width:7px;height:7px;border-radius:50%;background:#c1693c;margin-right:6px;vertical-align:1px}
.pin.marker{background:#163f38;color:#fff;border:1px solid #fffcf5c9}.pin.marker::before{background:#ffd082}
.pin.marker:hover,.pin.marker[aria-pressed=true]{background:#984c2c}
.map{background:#f7f3e9;padding:var(--head) 5% var(--foot)}.map svg{width:100%;height:100%;display:block}
.map [data-room],.map [data-item]{cursor:pointer}.map [data-room]:hover>.surface,.map [data-item]:hover{fill:#e2c697}
.map.mini{inset:auto auto var(--foot) var(--pad);width:174px;height:132px;padding:8px;border-radius:9px;box-shadow:0 2px 12px #11201425}
.message{position:absolute;left:50%;top:var(--head);transform:translateX(-50%);border-radius:6px;background:#fffdf5;padding:8px 14px;text-align:center;max-width:88%;width:max-content;max-height:24%;overflow:auto;overflow-wrap:anywhere}
.detail{position:absolute;right:var(--pad);top:var(--head);width:min(340px,100% - 2*var(--pad));max-height:calc(100% - var(--head) - var(--foot));padding:15px 18px;overflow:auto;overscroll-behavior:contain;border-radius:12px;box-shadow:0 6px 24px #20251835;background:#fffdf6;overflow-wrap:anywhere}
.detail .close{position:sticky;top:0;float:right;min-width:40px;font-size:21px;margin:0 0 4px 8px;padding:0}
.content button{display:block;margin-top:12px}.content img{display:block;margin-top:12px;width:100%;max-height:40cqh;object-fit:contain;border-radius:6px}
.content>:first-child{margin-top:0}.content>:last-child{margin-bottom:0}
@container viewer (max-width:980px){
 .brand span{display:none}.brand b{font-size:22px}.brand{padding:8px 10px;flex-shrink:0}
 .bar{gap:5px}.frame{font-size:13px}.lights button{padding:0 9px}
 .switch,.objects,::slotted(select){padding:0 6px;max-width:19cqw}
}
@container viewer (max-height:490px){
 .frame{--head:63px;--foot:63px}.top{top:5px}.bottom{bottom:6px}
 .map.mini{width:112px;height:84px;padding:5px}
}
@container viewer (max-width:680px){
 .frame{--head:111px;--foot:69px}.top{top:8px;flex-wrap:wrap;row-gap:3px}.bottom{bottom:9px}
 .top .lights{order:-1;padding:3px}.lights button{padding:0 6px}.brand{order:-3;padding:8px}.brand b{font-size:20px}
 .top::before{content:'';flex-basis:100%}.switch,.objects{order:1}
 .switch,.objects,::slotted(select){flex:1 1 27cqw;max-width:100%}
 .map{padding-inline:10px}.map text{transform-box:fill-box;transform-origin:center;transform:scale(1.24)}.map.mini{width:116px;height:92px;padding:5px}
 .bottom .tray{padding:4px;gap:1px}
 .bottom button,.rooms{padding:0 8px}.bottom :is(.back,.next,.prev){padding:0;width:34px}
 .rooms{max-width:34cqw}
}
@container viewer (min-width:375px) and (max-width:680px) and (min-height:491px){
 ::slotted(select){order:-2;flex:0 1 124px}
}
@container viewer (max-width:680px) and (max-height:490px){
 .frame{--head:56px;--foot:56px;font-size:12px}.brand{display:none}
 .top{top:5px;flex-wrap:nowrap}.top::before{display:none}.top .lights{order:2}.lights button{padding:0 5px}
 .switch,.objects,::slotted(select){flex-basis:0;padding:0 3px}.bottom{bottom:4px}
 .zoom button{min-height:32px}.map.mini{width:96px;height:72px}
}
@container viewer (min-width:375px) and (max-width:389px){
 .lights button{padding:0 4px}
}
@container viewer (max-width:374px){
 .frame{font-size:12px}.lights button{padding:0 6px}.bottom button,.rooms{padding:0 5px}
 .bottom :is(.back,.next,.prev){width:30px}
}
`

export function panel(host, controls) {
  const shell = host.ownerDocument.createElement('div')
  shell.style.cssText = 'width:100%;height:100%;container:viewer/size;min-height:260px'
  const root = shell.attachShadow({ mode: 'open' })
  root.innerHTML = `<style>${css}</style><section class="frame" aria-label="Architectural tour">
 <canvas tabindex="0" aria-label="Tour view. Drag or use arrow keys to turn, plus and minus to zoom. W A S D to move in Walk mode. Page Up or Page Down to visit rooms. P for plan, R to reset, Escape to go back."></canvas>
 <div class="map" hidden></div><div class="pins"></div>
 <div class="bar top"><div class="brand"><b>Bellotto</b><span></span></div>
 <slot name="example"></slot>
 <select aria-label="Floor or property" class="switch"></select>
 <select aria-label="Objects and annotations" class="objects"></select>
 <div class="lights tray" role="group" aria-label="Lighting" hidden><button data-light="day">Day</button><button data-light="dusk">Dusk</button><button data-light="night">Night</button></div></div>
 <div class="message" role="status" hidden></div>
 <div class="tray zoom"><button aria-label="Zoom in">+</button><button aria-label="Zoom out">−</button><button aria-label="Reset view">↺</button></div>
 <div class="tray stride" role="group" aria-label="Walk" hidden>
 <button class="backward" aria-label="Step backward">↓</button><button class="forward" aria-label="Step forward">↑</button>
 </div>
 <div class="bar bottom"><div class="tray">
 <button class="back" aria-label="Go back">←</button><button class="plan">Plan</button>
 <button class="prev" aria-label="Previous room">‹</button>
 <select aria-label="Visit room" class="rooms"></select>
 <button class="next" aria-label="Next room">›</button>
 <button class="walk">Walk</button><button class="enter primary">Enter</button>
 </div></div>
 <aside role="dialog" tabindex="-1" aria-label="Object details" class="detail" hidden>
 <button class="close" aria-label="Close details">×</button><div class="content"></div>
 </aside></section>`
  const get = (s) => root.querySelector(s)
  if (!controls) for (const e of root.querySelectorAll('.bar,.zoom')) e.hidden = true
  host.append(shell)
  return { get, root, shell }
}

const ringPath = (ring) => 'M' + ring.map((p) => p.join(' ')).join('L') + 'Z'

// Centre labels in a real horizontal span. A bounding-box centre can be in
// the courtyard, a shaft, or entirely outside a concave room.
function label(rings, name, size) {
  const [, y, , height] = bounds2(rings[0])
  const segments = rings.flatMap(edges)
  let best
  for (const fraction of [0.5, 0.25, 0.75]) {
    const row = y + fraction * height
    const hits = segments
      .filter(([a, b]) => a[1] > row !== b[1] > row)
      .map(([a, b]) => a[0] + ((b[0] - a[0]) * (row - a[1])) / (b[1] - a[1]))
      .sort((a, b) => a - b)
    for (let i = 1; i < hits.length; i += 2) {
      const w = hits[i] - hits[i - 1]
      if (!best || best.w < w) best = { x: (hits[i] + hits[i - 1]) / 2, row, w }
    }
  }
  if (!best) return ''
  const font = Math.min(size, (best.w * 1.5) / Math.max(1, name.length), height * 0.62)
  return `<text x="${best.x}" y="${best.row}" text-anchor="middle" dominant-baseline="central" fill="#163f38" font-weight="600" font-size="${font}" paint-order="stroke" stroke="#fffdf6" stroke-width="${font * 0.28}" stroke-linejoin="round">${escape(name)}</text>`
}

function sitePlan(plan, scope, active, mini, selected) {
  const [x, y, , right, bottom] = scope.bounds
  const colors = {
    lawn: '#dce4ca',
    tree: '#95b487',
    path: '#f4ede0',
    road: '#c6c7bc',
    parking: '#ccc8bb',
    water: '#92c3ca',
  }
  const ground = plan.document.features
    .map((f) => {
      const { x, y, width: w, depth: h } = f
      const attrs = `data-item="${escape(f.id)}" fill="${selected === f.id ? '#dc9465' : (colors[f.kind] ?? '#decfb4')}" stroke="#567164" stroke-width=".023"`
      return f.kind === 'tree'
        ? `<ellipse ${attrs} cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}"/>`
        : `<path ${attrs} d="${ringPath(rect2(x, y, w, h))}"/>`
    })
    .join('')
  const buildings = plan.document.buildings
    .map((b) => {
      const id = 'building/' + b.id
      const wings = b.wings.map((w) => {
        const ground = w.model.floors[0]
        const toWorld = ([x, y]) => {
          const [u, v] = spin([w.x + x, w.y + y], b.rotation)
          return [u + b.x, v + b.y]
        }
        const rings = [plate(w, ground), ...(ground.voids ?? []).map((o) => o.polygon)].map((r) =>
          r.map(toWorld),
        )
        const outlines = `<path class="surface" fill-rule="evenodd" d="${rings.map(ringPath).join('')}" stroke="#314c45" stroke-width=".09"/>`
        const cores = (w.cores ?? [])
          .filter((core) => core.from <= 0 && core.to >= 0)
          .map(
            (core) =>
              `<path d="${ringPath(rect2(core.x, core.y, core.width, core.depth).map(toWorld))}" fill="#b3aa99" stroke="#786c5b" stroke-width=".05"/>`,
          )
          .join('')
        return { outlines: outlines + cores, rings, area: w.width * w.depth }
      })
      const largest = wings.reduce((a, b) => (a.area >= b.area ? a : b))
      return `<g data-room="${escape(id)}" fill="${id === active || selected === b.id ? '#b3d3bd' : '#e4d3b1'}"><title>${escape(b.name ?? b.id)}</title>
      ${wings.map((w) => w.outlines).join('')}${mini ? '' : label(largest.rings, b.name ?? b.id, 0.61)}</g>`
    })
    .join('')
  return `<svg role="img" aria-label="Site plan" viewBox="${x - 1} ${y - 1} ${right - x + 2} ${bottom - y + 2}">${ground + buildings}</svg>`
}

function heading(scope, pose, mini) {
  const eye = transform(scope, pose.eye, true),
    target = transform(scope, pose.target, true)
  const angle = (Math.atan2(target[1] - eye[1], target[0] - eye[0]) * 180) / Math.PI
  return `translate(${eye[0]} ${eye[1]}) rotate(${angle}) scale(${mini ? 2.45 : 1})`
}

// Camera motion changes one transform, preserving DOM identity for all targets.
export function updateHeading(map, scope, pose, mini) {
  map.querySelector('[data-heading]')?.setAttribute('transform', heading(scope, pose, mini))
}

export function floorPlan(plan, scope, pose, active, mini, selected) {
  if (scope.exterior) return sitePlan(plan, scope, active, mini, selected)
  const level = levelOf(plan, scope)
  const [x, y, w, h] = bounds2(level.spaces.flatMap((s) => s.polygon))
  const names = new Map(plan.stops.filter((s) => s.scope === scope.id).map((s) => [s.id, s.name]))
  const rooms = level.spaces
    .map((s) => {
      const id = scope.prefix + s.id,
        name = names.get(id) ?? s.name ?? s.id
      const rings = [s.polygon, ...holesOf(s)]
      // Draw rugs and other broad footprints below small selectable objects.
      const items = s.items
        .slice()
        .sort(
          (a, b) =>
            Number(scope.prefix + a.id === selected) - Number(scope.prefix + b.id === selected) ||
            b.width * b.depth - a.width * a.depth,
        )
        .map((item) => {
          const itemId = scope.prefix + item.id
          const style =
            itemId === selected
              ? 'fill="#e99a5c" stroke="#803e1f" stroke-width=".055"'
              : 'fill="#e9ddc9" stroke="#948263" stroke-width=".025"'
          return `<path data-item="${escape(itemId)}" d="${ringPath(outline(item))}" ${style}><title>${escape(item.name ?? item.kind)}</title></path>`
        })
        .join('')
      const fill =
        id === active || selected === id ? '#bcdbc6' : s.kind === 'balcony' ? '#f2ebde' : '#fffdf7'
      return `<g data-room="${escape(id)}" fill="${fill}"><title>${escape(name)}</title>
      <path class="surface" d="${rings.map(ringPath).join('')}" stroke="#314c45" stroke-width=".09" fill-rule="evenodd"/>
      ${items}${mini ? '' : label(rings, name, 0.32)}</g>`
    })
    .join('')
  const doors = level.openings
    .map((o) => {
      const id = scope.prefix + o.id
      const stroke =
        id === selected
          ? '#bf6025'
          : o.kind === 'divider'
            ? '#314c45'
            : ['window', 'skylight'].includes(o.kind)
              ? '#6da4b1'
              : isClosed(o) || (!o.b && o.kind === 'entrance')
                ? '#835331'
                : o.b
                  ? '#fffdf7'
                  : '#6da4b1'
      return `<path data-item="${escape(id)}" d="M${o.start}L${o.end}" stroke-width=".118" stroke="${stroke}"/>`
    })
    .join('')
  const arrow =
    active && pose?.eye && pose?.target
      ? `<g data-heading="" transform="${heading(scope, pose, mini)}" pointer-events="none">
      <path d="M0 0L.91-.58Q1.22 0 .91 .58Z" fill="#ab461b" fill-opacity=".17"/>
      <path d="M.36 0L-.19 .2L-.09 0L-.19-.2Z" fill="#ae431b" stroke="#fff" stroke-width=".05"/></g>`
      : ''
  return `<svg role="img" aria-label="${escape(scope.name)} floor plan" viewBox="${x - 0.2} ${y - 0.2} ${w + 0.4} ${h + 0.4}">${rooms + doors + arrow}</svg>`
}
