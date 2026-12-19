"""Record offline navigation after npm run build, using Playwright's Chromium and ffmpeg.

CHROMIUM_PATH selects an executable, TOUR_DRIVER=metal requests Apple GPU
acceleration in place of deterministic SwiftShader. The two showcase tours
run directly from dist/tour.html. Extra fixtures reuse the same emitted modules
in memory after unloading the demo viewer. No recording hooks ship with it.
"""
import hashlib
import json
import math
import os
from pathlib import Path
from time import monotonic

from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parents[2]
demo = root / 'dist/tour.html'
output = root / 'dist/tour-review'
size = dict(width=960, height=600)


def visit(page, record):
    page.goto(demo.as_uri())
    page.locator('.enter').wait_for()
    renderer = page.locator('canvas').evaluate("""c => {
      const gl = c.getContext('webgl2')
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
    }""")
    print(renderer, flush=True)
    assert not page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")
    record('Juniper House')
    page.locator('.enter').click()
    record('Main floor')
    page.locator('.enter').click()
    record('Living room')

    # Observe the real SVG locator while the visitor crosses the arch. Do not
    # change the clock or synthesize intermediate poses on a slow driver.
    page.locator('.map').evaluate("""map => {
      const t = performance.now()
      window.track = []
      const sample = () => {
        const transform = map.querySelector('[data-heading]')?.getAttribute('transform')
        if (!transform) return
        const [x,y,a] = transform.match(/[-+.0-9e]+(?=[ )])/g).map(Number)
        const last = track.at(-1)
        if (!last || last.x !== x || last.y !== y || last.a !== a)
          track.push({ms:performance.now()-t,x,y,a})
      }
      sample()
      window.observer = new MutationObserver(sample)
      observer.observe(map,{childList:true,attributes:true,subtree:true})
    }""")
    page.locator('.rooms').select_option(label='Dining room')
    page.wait_for_function("""() => {
      const s = document.querySelector('main > div').shadowRoot
      return s.querySelector('.brand span').textContent === 'Dining room' &&
             track.length > 4 &&
             s.querySelector('.map [data-heading]')
    }""", timeout=60000)
    page.evaluate("""() => new Promise(resolve => {
      let prior = track.length, since = performance.now()
      function stable(t) {
        if (prior !== track.length) { prior = track.length; since = t }
        if (t - since > 650) resolve()
        else requestAnimationFrame(stable)
      }
      requestAnimationFrame(stable)
    })""")
    path = page.evaluate('() => {observer.disconnect(); return track}')
    gaps = [math.hypot(b['x'] - a['x'], b['y'] - a['y']) for a, b in zip(path, path[1:])]
    assert path[0]['x'] < 5 < path[-1]['x'] and max(gaps) < .3
    record('Dining room', track=path, maxStepMetres=max(gaps))
    page.locator('.plan').click()
    page.locator('.map:not(.mini)').wait_for()
    record('Dining room', plan=True)
    page.locator('.back').click()
    page.locator('.map.mini').wait_for()
    record('Dining room', plan=False)

    page.locator('#house').select_option('birch')
    page.wait_for_function('() => !!window.tourReview')
    page.locator('.enter').click()
    record('Living', state=True)
    page.locator('.switch').select_option(label='Apartment 2')
    record('Main floor', state=True, transfer='transfer')
    page.locator('.enter').click()
    record('Living', state=True)

    # Reuse the bundled public API without changing the app file. Only the
    # following scenes are supplemental inputs from the local test driver.
    code = page.locator('script[type=module]').text_content()
    start = code.index("const house = document.querySelector('#house')")
    page.add_script_tag(content=code[:start] + '\nwindow.captureKit={lib,modules}', type='module')
    page.wait_for_function('()=>!!window.captureKit')
    page.evaluate("""() => {
      const {lib,modules} = captureKit
      window.mountModel = model => {
        tourReview.viewer.destroy()
        const plan = modules.tourPlan.compileTour(model)
        const viewer = modules.tourViewer.createTourViewer(document.querySelector('main'),plan)
        window.tourReview = {plan,viewer}
      }
    }""")
    linked = json.loads((root / 'examples/linked.json').read_text())
    page.evaluate('model => mountModel(model)', linked)
    page.locator('.enter').click()
    record('Main floor', state=True)
    page.locator('.switch').select_option(index=2)
    record('Upper floor', state=True, transfer='transfer')
    page.locator('.rooms').select_option(label='Study')
    record('Study', state=True)

    for blocked in (True, False):
        evidence = page.evaluate("""blocked => {
          const {lib} = captureKit
          const model = lib.apartment('studio')
          const level = model.levels[0]
          const living = level.spaces.find(s=>s.id==='l0-n0')
          living.name = blocked ? 'Blocked doorway' : 'Separated room'
          if (blocked) living.items=[lib.fixture('wardrobe','block',1.75,3.8,{width:1.75,depth:.55})]
          else level.openings=level.openings.filter(o=>o.id!=='l0-o1')
          mountModel(model)
          return {
            graph:lib.createScene(model).route('l0-n0','l0-hall'),
            portal:tourReview.plan.transitions.find(t=>t.opening==='l0-o1') ?? null
          }
        }""", blocked)
        if blocked:
            assert evidence['graph'] and not evidence['portal']['clear']
        else:
            assert not evidence['graph'] and not evidence['portal']
        page.locator('.enter').click()
        record('Blocked doorway' if blocked else 'Separated room', state=True, **evidence)
        page.locator('.rooms').select_option(label='Corridor')
        page.wait_for_function("() => tourReview.viewer.getState().stop==='l0-hall'")
        assert 'Direct visit' in page.locator('.message').inner_text()
        record('Corridor', state=True, transfer='direct')
        page.locator('.plan').click()
        record('Corridor', state=True, plan=True)
    return renderer


def run(browser):
    output.mkdir(exist_ok=True, parents=True)
    context = browser.new_context(viewport=size, device_scale_factor=1, reduced_motion='no-preference',
                                  record_video_dir=output, record_video_size=size, offline=True)
    page = context.new_page()
    errors, stops = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    digest = hashlib.sha256(demo.read_bytes()).hexdigest()
    start = monotonic()

    def record(name, state=False, transfer=None, **extra):
        shown = page.locator('.brand span').inner_text()
        assert shown == name, (shown, name)
        row = dict(name=name, elapsed=round(monotonic() - start, 3), **extra)
        if state:
            s = page.evaluate('tourReview.viewer.getState()')
            assert s['backend'] == 'webgl2'
            if transfer:
                assert s['transfer'] == transfer
            row.update({k: s[k] for k in ('mode', 'stop', 'scope', 'transfer')})
            row['eye'] = s['pose']['eye']
        stops.append(row)
        print(row['elapsed'], name, flush=True)
        page.wait_for_timeout(770 if transfer else 520)

    try:
        renderer = visit(page, record)
        assert not errors, errors
    finally:
        context.close()
    movie = output / 'visit.webm'
    Path(page.video.path()).replace(movie)
    assert movie.stat().st_size > 10000
    data = dict(browser=browser.version, viewport=size, source=digest, renderer=renderer,
                reducedMotion=False, stops=stops, errors=errors)
    (output / 'navigation.json').write_text(json.dumps(data, indent=2) + '\n')


if __name__ == '__main__':
    with sync_playwright() as pw:
        drivers = {
            'metal': ['--enable-gpu', '--use-angle=metal'],
            'swiftshader': ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
        }
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),
                                     args=drivers[os.environ.get('TOUR_DRIVER', 'swiftshader')])
        try:
            run(browser)
        finally:
            browser.close()
