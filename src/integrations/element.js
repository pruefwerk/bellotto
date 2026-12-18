import { createScene } from '../index.js'
export function registerArchitecture(name = 'pruefwerk-architecture') {
  const prior = customElements.get(name)
  if (prior) {
    if (prior.architectureRegistration !== registerArchitecture)
      throw Error('Element already registered')
    return prior
  }
  class Architecture extends HTMLElement {
    static architectureRegistration = registerArchitecture
    #scene
    #options = {}
    #projected
    constructor() {
      super()
      const root = this.attachShadow({ mode: 'open' })
      const activate = (e) => {
        const ref = e.target.closest('[data-attachments]')
        if (!ref) return
        if (e.type === 'keydown') {
          if (!['Enter', ' '].includes(e.key)) return
          e.preventDefault()
        }
        this.dispatchEvent(
          new CustomEvent('select', {
            detail: ref.dataset.attachments.split(' '),
            bubbles: true,
            composed: true,
          }),
        )
      }
      root.addEventListener('keydown', activate)
      root.addEventListener('click', activate)
    }
    set model(input) {
      this.#update(input ? createScene(input) : undefined, this.#options)
    }
    get model() {
      return this.#scene?.document()
    }
    set options(input) {
      this.#update(this.#scene, structuredClone(input ?? {}))
    }
    get options() {
      return structuredClone(this.#options)
    }
    get svg() {
      return this.#projected?.svg ?? ''
    }
    #update(scene, options) {
      const next = scene?.project(options)
      const focus = this.shadowRoot.activeElement?.dataset.attachments
      this.shadowRoot.innerHTML =
        '<style>:host{display:block}svg{display:block;width:100%;height:auto}[data-attachments]{cursor:pointer}:focus-visible{outline:3px solid #1854aa}</style>' +
        (next?.svg ?? '')
      this.#projected = next
      this.#scene = scene
      this.#options = options
      if (focus)
        for (const e of this.shadowRoot.querySelectorAll('[data-attachments]'))
          if (e.dataset.attachments === focus) e.focus({ preventScroll: true })
    }
  }
  customElements.define(name, Architecture)
  return Architecture
}
