"""Measure Birch House from the public ESM entry, served on loopback only.

Use CHROMIUM_PATH to select a Chromium binary. Run without options for hardware
if available, with a separate software smoke. --probe just reports WebGL.
Frame intervals are browser animation timestamps, not GPU completion times.
"""
import argparse
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import math
import os
from pathlib import Path
import platform
from threading import Thread

from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parents[2]
out = root / 'dist/tour-review'
size = dict(width=1440, height=900)
sources = {
    '/' + path.relative_to(root).as_posix(): path.read_bytes()
    for path in [root / 'examples/spatial.mjs', *sorted((root / 'src').rglob('*.js'))]
}


class Modules(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/':
            body = b'<!doctype html><style>body{margin:0}main{height:100vh}</style><main></main>'
            mime = 'text/html'
        elif self.path in sources:
            body, mime = sources[self.path], 'text/javascript'
        else:
            return self.send_error(404)
        self.send_response(200)
        self.send_header('Content-Type', mime + ';charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


driver = """c => {
  const gl = c.getContext('webgl2')
  if (!gl) return null
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  return {
    vendor: gl.getParameter(debug ? debug.UNMASKED_VENDOR_WEBGL : gl.VENDOR),
    renderer: gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
    version: gl.getParameter(gl.VERSION)
  }
}"""


setup = """async () => {
  const start = performance.now()
  const [{createScene,createMarkerChannel},{compileTour,createTourViewer},{residence}] =
    await Promise.all([import('/src/index.js'),import('/src/tour/tour.js'),import('/examples/spatial.mjs')])
  const loaded = performance.now()
  const input = residence(), scene = createScene(input), channel = createMarkerChannel(scene)
  const apartment = Object.keys(input.interiors)[0]
  const before = performance.now()
  const plan = compileTour(scene,{apartment,presentation:true})
  const compiled = performance.now()
  const viewer = createTourViewer(document.querySelector('main'),plan,{markerChannel:channel})
  const mounted = performance.now()
  const canvas = document.querySelector('main>div').shadowRoot.querySelector('canvas')
  const gl = canvas.getContext('webgl2')
  if(viewer.getState().backend !== 'webgl2') throw Error(viewer.getState().reason)
  gl.finish()
  const submitted = performance.now()
  const raf = () => new Promise(requestAnimationFrame)
  await raf(); await raf()
  const prefix = plan.scopes.find(s=>s.apartment===apartment).prefix
  const rooms = ['l0-s0','l0-s1'].map(id=>prefix+id)
  Object.assign(window,{raf,viewer,channel,plan,canvas,rooms})
  return {
    importMs: loaded-start, modelMs:before-loaded, compileMs:compiled-before,
    mountMs:mounted-compiled, firstFinishMs:submitted-mounted,
    readyMs:performance.now()-start, stats:viewer.getState().stats,
    pixels:[canvas.width,canvas.height], dpr:devicePixelRatio,
    subscriptions:channel.stats().subscribers
  }
}"""


# Playwright starts a real drag. Replay the same pointer at an analytic position
# per frame to avoid including Python event-delivery round trips in the samples.
trace = """async ({name,ms,warmup,updates}) => {
  const initial = viewer.getState()
  const rev = channel.stats().revision
  const start = await raf()
  let prev=start, t=0, sent=0, arrived=0, walking=false
  const times = []
  const departed = []
  function publish(due) {
    while(sent<due) {
      const attachment=['L1','K1','B1'][sent%3]
      const text=((warmup ? 14 : 19)+(sent%47)/10).toFixed(1)+' °C'
      channel.patchMarkers([{attachment,text}])
      sent++
    }
  }
  // Include one complete navigation, even on a slow software rasterizer.
  while(t<ms || (warmup && name==='visits' && !arrived)) {
    if(name==='orbit') {
      const x = drag.x+220*Math.sin(t/1800), y = drag.y+47*Math.sin(t/2700)
      canvas.dispatchEvent(new PointerEvent('pointermove',{
        pointerId:drag.id, pointerType:'mouse', buttons:1, clientX:x,clientY:y
      }))
    }
    if(name==='visits' && !walking && (!warmup || !arrived)) {
      walking=true
      const next = rooms[Number(viewer.getState().stop===rooms[0])]
      viewer.goTo(next).then(done=>{ if(done) arrived++; walking=false })
      departed.push({at:t, to:next, transfer:viewer.getState().transfer})
    }
    if(name==='markers') {
      const due = Math.min(updates,Math.floor(t/ms*updates)+1)
      publish(due)
    }
    const now = await raf()
    times.push(now-prev)
    prev=now
    t=now-start
  }
  if(name==='markers') {
    // At low refresh the last sample may cross the deadline by several updates.
    publish(updates)
    await raf(); await raf()
  }
  const end=viewer.getState()
  const delta={}
  for (const k of ['frames','uploads','uploadBytes','builds','fallbacks','overlayFrames'])
    delta[k]=end.stats[k]-initial.stats[k]
  return {duration:t, times, departed, arrived, sent, delta, stats:end.stats,
    revisions:channel.stats().revision-rev, pixels:[canvas.width,canvas.height],
    stablePose:JSON.stringify(end.pose)===JSON.stringify(initial.pose),
    stableStop:end.stop===initial.stop, stableSelection:end.selection===initial.selection}
}"""


def measure(page, name, duration, warmup=False):
    config = dict(name=name, ms=duration, warmup=warmup, updates=67 if warmup else 1000)
    page.evaluate("""async ({name,warmup}) => {
      if(name!=='visits') await viewer.goTo(plan.initial)
      else if(warmup) await viewer.goTo(rooms[0])
      await raf(); await raf()
      if(name==='orbit') canvas.addEventListener('pointerdown', e=>{
        window.drag={id:e.pointerId,x:e.clientX,y:e.clientY}
      },{once:true})
    }""", config)
    if name == 'orbit':
        page.mouse.move(260, 440)
        page.mouse.down()
    result = page.evaluate(trace, config)
    if name == 'orbit':
        page.mouse.up()
    raw = result.pop('times')
    ordered = sorted(raw)
    result['frames'] = len(raw)
    result['estDropped60Hz'] = sum(max(0, round(d * .06) - 1) for d in raw)
    result['ms'] = {
        f'p{n}': round(ordered[math.ceil(n * len(raw) / 100) - 1], 3) for n in (50, 95, 99)
    }
    result['ms']['worst'] = round(max(raw), 3)
    result['intervalsMs'] = [round(x, 3) for x in raw]
    print('warmup' if warmup else 'trace', name, len(raw), result['ms'], result['delta'], flush=True)
    if name == 'markers':
        assert result['revisions'] == result['sent'] == config['updates']
        assert all(result[k] for k in ('stablePose', 'stableStop', 'stableSelection'))
        assert all(result['delta'][k] == 0 for k in ('builds', 'uploads', 'uploadBytes'))
    else:
        assert result['delta']['frames'] > 0 and not result['stablePose']
        assert all(d['transfer'] == 'walk' for d in result['departed'])
        if name == 'visits' and warmup:
            assert result['arrived'] == 1
    return result


def benchmark(browser, url, seconds):
    page = browser.new_page(viewport=size, device_scale_factor=1, reduced_motion='no-preference')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url)
    cold = page.evaluate(setup)
    assert cold['pixels'] == list(size.values()) and cold['dpr'] == 1
    assert cold['subscriptions'] > 0, 'No marker channel subscription'
    data = dict(browser=browser.version, cold=cold, driver=page.evaluate('() => (' + driver + ')(canvas)'))
    print('cold', cold, flush=True)
    data['warmup'] = {}
    for scenario in ('orbit', 'visits', 'markers'):
        data['warmup'][scenario] = measure(page, scenario, 2000, warmup=True)
        data[scenario] = measure(page, scenario, seconds * 1000)
    data['released'] = page.evaluate("""() => {
      viewer.destroy()
      const stats=viewer.getState().stats
      const subscribers=channel.stats().subscribers
      channel.destroy()
      return {gpuBytes:stats.gpuBytes,subscribers}
    }""")
    assert data['released'] == dict(gpuBytes=0, subscribers=0)
    assert not errors, errors
    page.close()
    return data


def run(url, probe):
    digest = hashlib.sha256(b''.join(sources.values())).hexdigest()
    data = dict(system=platform.platform(), sources=digest, probes={})
    with sync_playwright() as pw:
        for api in ('metal', 'swiftshader'):
            args = ['--enable-gpu', '--use-angle=metal'] if api == 'metal' else [
                '--enable-unsafe-swiftshader', '--use-angle=swiftshader']
            browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'), args=args)
            try:
                page = browser.new_page()
                info = page.evaluate("() => (" + driver + ")(document.createElement('canvas'))")
                page.close()
                data['probes'][api] = info
                print(api, info, flush=True)
                if probe or not info:
                    continue
                if api == 'metal' and 'Metal' not in info['renderer']:
                    continue
                seconds = 2 if 'metal' in data else 30
                data[api] = benchmark(browser, url, seconds)
                data[api]['secondsPerTrace'] = seconds
                (out / 'performance.json').write_text(json.dumps(data, indent=2) + '\n')
            finally:
                browser.close()
    if not probe:
        assert 'swiftshader' in data or 'metal' in data


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--probe', action='store_true')
    args = parser.parse_args()
    out.mkdir(exist_ok=True, parents=True)
    if args.probe:
        run(None, True)
        raise SystemExit(0)
    with ThreadingHTTPServer(('127.0.0.1', 0), Modules) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            run('http://127.0.0.1:' + str(server.server_port), args.probe)
        finally:
            server.shutdown()
