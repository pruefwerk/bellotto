import { createElement, useEffect, useRef, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h, ref, onMounted, onUnmounted } from 'vue'
import { createScene, apartment } from '@pruefwerk/bellotto'
import { createViewer } from '@pruefwerk/bellotto/viewer'
import { registerArchitecture } from '@pruefwerk/bellotto/element'
const doc = apartment('family'),
  scene = createScene(doc)
function attach(host, prefix, style) {
  const viewer = createViewer(host, scene, { view: 'isometric', prefix, style })
  return () => viewer.destroy()
}
function Drawing() {
  const host = useRef(null)
  useEffect(() => attach(host.current, 'react', 'technical'), [])
  return createElement('div', { ref: host })
}
const VueDrawing = {
  setup() {
    const host = ref(null)
    let dispose
    onMounted(() => {
      dispose = attach(host.value, 'vue', 'watercolor')
    })
    onUnmounted(() => dispose?.())
    return () => h('div', { ref: host })
  },
}
registerArchitecture('bellotto-drawing')
function mount() {
  const root = createRoot(document.querySelector('#react'))
  root.render(createElement(StrictMode, null, createElement(Drawing)))
  const app = createApp(VueDrawing)
  app.mount('#vue')
  const el = document.createElement('bellotto-drawing')
  el.options = { view: 'isometric', style: 'ink', prefix: 'element' }
  el.model = doc
  document.querySelector('#element').appendChild(el)
  return () => {
    root.unmount()
    app.unmount()
    el.remove()
  }
}
let stop = mount()
document.querySelector('#toggle').onclick = (e) => {
  if (stop) {
    stop()
    stop = null
  } else stop = mount()
  e.target.textContent = stop ? 'Unmount all' : 'Mount all'
}
