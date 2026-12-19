import { outline } from '../engine/apartment.js'
import { holesOf } from '../engine/regions.js'
import { levelOf, transform } from './tourPlan.js'
import { escape } from '../engine/model.js'

const css = `
*{box-sizing:border-box}
.frame{position:relative;width:100%;height:100%;min-height:260px;overflow:hidden;color:#163f38;background:radial-gradient(ellipse at 48% 38%,#fffcf2,#e3ded0);font:500 14px/1.3 system-ui,sans-serif;isolation:isolate}
canvas,.pins,.map{position:absolute;inset:0;width:100%;height:100%}
canvas{touch-action:none;cursor:grab}canvas:active{cursor:grabbing}
[hidden]{display:none!important}.pins{pointer-events:none}
button,select{cursor:pointer;background:#fffdf6;color:#183d37;border:1px solid #203f371c;font:inherit;border-radius:8px;min-height:40px;padding:0 14px;max-width:100%}
button:hover,select:hover{background:#edf1e9}button[aria-pressed=true],.primary{background:#153f35;color:white}
button:focus-visible,select:focus-visible,canvas:focus-visible{outline:3px solid #d17e43;outline-offset:-3px}
.bar{position:absolute;left:2.5%;right:2.5%;display:flex;align-items:center;gap:8px;pointer-events:none}
.bar>*{pointer-events:auto}.top{top:18px}.bottom{bottom:19px;justify-content:center}
.brand,.tray{display:flex;align-items:center;background:#fffcf5f5;padding:5px;border-radius:12px;box-shadow:0 3px 20px #24220b12;gap:3px;max-width:100%}
.brand{padding:7px 14px;gap:13px;margin-right:auto}
.brand b{font:600 25px Georgia,serif;letter-spacing:-1px}.brand span{border-left:1px solid #cec8b9;padding-left:13px;max-width:26vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tray button,.tray select{border:0;background-color:transparent}.tray button:hover{background:#e8e7dc}.tray button[aria-pressed=true],.tray .primary{background:#163f38}
.switch{max-width:22vw}.rooms{max-width:30vw}.zoom{position:absolute;right:2.5%;bottom:88px;flex-direction:column}.zoom button{font-size:21px;width:40px;padding:0}
.pin{pointer-events:auto;position:absolute;transform:translate(-50%,-50%);border-radius:24px;padding:0 12px;min-height:34px;background:#fffcf5f5;box-shadow:0 3px 14px #20251830;white-space:nowrap;font-size:13px}
.pin::before{content:'';display:inline-block;width:7px;height:7px;border-radius:50%;background:#c1693c;margin-right:6px;vertical-align:1px}
.map{background:#f7f3e9;padding:84px 6% 90px}.map svg{width:100%;height:100%}.map [data-room]{cursor:pointer}.map [data-room]:hover{fill:#e2c697}
.map.mini{inset:auto auto 90px 2.5%;width:174px;height:132px;padding:8px;border-radius:9px;box-shadow:0 2px 12px #11201425}
.message{position:absolute;left:50%;top:92px;transform:translateX(-50%);border-radius:6px;background:#fffdf5;padding:8px 14px;text-align:center;max-width:80%;pointer-events:none}
@container viewer (max-width:760px){.brand span{display:none}.brand b{font-size:21px}.bar{gap:4px}.brand{padding:8px}.switch{max-width:34vw}.tray button,.tray select{padding:0 9px}.map.mini{width:110px;height:90px}.top{top:10px;flex-wrap:wrap}.bottom{bottom:10px}.map{padding:122px 10px 80px}.message{top:114px}.frame{font-size:13px}.top .lights{margin-left:auto}.switch{max-width:31vw}.tray.lights{padding:3px}.lights button{padding:0 6px}.top .brand{margin-right:0}.top{justify-content:space-between}.rooms{max-width:29vw}}
@container viewer (max-height:490px){.bar.top{top:5px}.bottom{bottom:6px}.zoom,.map.mini{bottom:64px}.map{padding:66px 10px}.map.mini{width:105px;height:82px;padding:5px}.message{top:56px}}
`
export function panel(host, controls) {
  const shell = host.ownerDocument.createElement('div')
  shell.style.cssText = 'width:100%;height:100%;container:viewer/size;min-height:260px'
  const root = shell.attachShadow({ mode: 'open' })
  root.innerHTML = `<style>${css}</style><section class="frame" aria-label="Architectural tour">
 <canvas tabindex="0" aria-label="Tour view. Drag to turn. Escape to go back."></canvas>
 <div class="map" hidden></div><div class="pins"></div>
 <div class="bar top"><div class="brand"><b>Bellotto</b><span></span></div>
 <select aria-label="Floor or property" class="switch"></select>
 <div class="lights tray" hidden><button data-light="day">Day</button><button data-light="dusk">Dusk</button><button data-light="night">Night</button></div></div>
 <div class="message" role="status" hidden></div>
 <div class="tray zoom"><button aria-label="Zoom in">+</button><button aria-label="Zoom out">−</button><button aria-label="Reset view">↺</button></div>
 <div class="bar bottom"><div class="tray">
 <button class="back" aria-label="Go back">←</button><button class="plan">Plan</button>
 <select aria-label="Visit room" class="rooms"></select><button class="enter primary">Enter</button>
 </div></div></section>`
  const get = (s) => root.querySelector(s)
  if (!controls) for (const e of root.querySelectorAll('.bar,.zoom')) e.hidden = true
  host.append(shell)
  return { get, root, shell }
}
export function floorPlan(plan, scope, pose, selected, mini) {
  if (scope.exterior) {
    const [x, y, , x1, y1] = scope.bounds
    const wings = plan.document.buildings
      .map((b) =>
        b.wings
          .map(
            (w) =>
              `<rect transform="translate(${b.x} ${b.y}) rotate(${b.rotation})" x="${w.x}" y="${w.y}" width="${w.width}" height="${w.depth}" fill="#e3d2ac" stroke="#243e38" stroke-width=".12"/>`,
          )
          .join(''),
      )
      .join('')
    return `<svg viewBox="${x - 1} ${y - 1} ${x1 - x + 2} ${y1 - y + 2}">${wings}</svg>`
  }
  const level = levelOf(plan, scope),
    points = level.spaces.flatMap((s) => s.polygon)
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]),
    x = Math.min(...xs),
    y = Math.min(...ys)
  const d = (ring) => 'M' + ring.map((p) => p.join(' ')).join('L') + 'Z'
  const eye = transform(scope, pose.eye, true),
    target = transform(scope, pose.target, true)
  const rooms = level.spaces
    .map((s) => {
      const id = scope.prefix + s.id,
        stop = plan.stops.find((q) => q.id === id)
      const [cx, cy] = transform(scope, stop.focus, true)
      return `<g data-room="${escape(id)}" fill="${id === selected ? '#c5dccb' : '#fffdf7'}"><title>${escape(stop.name)}</title>
 <path d="${[s.polygon, ...holesOf(s)].map(d).join('')}" stroke="#314c45" stroke-width=".09" fill-rule="evenodd"/>
 ${s.items.map((i) => `<path data-item="${escape(scope.prefix + i.id)}" d="${d(outline(i))}" fill="#e9ddc9" stroke="#948263" stroke-width=".025"/>`).join('')}
 ${mini ? '' : `<text x="${cx}" y="${cy}" text-anchor="middle" fill="#163f38" font-size=".26" paint-order="stroke" stroke="#fffcf2" stroke-width=".07">${escape(stop.name)}</text>`}</g>`
    })
    .join('')
  const doors = level.openings
    .map(
      (o) =>
        `<path d="M${o.start}L${o.end}" stroke-width=".11" stroke="${o.b ? '#fffdf7' : '#7ba6ab'}" />`,
    )
    .join('')
  const arrow = selected
    ? `<g transform="translate(${eye[0]} ${eye[1]}) rotate(${(Math.atan2(target[1] - eye[1], target[0] - eye[0]) * 180) / Math.PI}) scale(${mini ? 2 : 1})" pointer-events="none"><path d="M.36 0L-.19 .2L-.09 0L-.19-.2Z" fill="#ae431b" stroke="#fff" stroke-width=".05"/></g>`
    : ''
  return `<svg viewBox="${x - 0.2} ${y - 0.2} ${Math.max(...xs) - x + 0.4} ${Math.max(...ys) - y + 0.4}">${rooms + doors + arrow}</svg>`
}
