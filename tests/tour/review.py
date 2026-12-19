"""Capture matched study and generated Birch House views. Run after npm run build.

Set KIT to the extracted handoff directory, CHROMIUM_PATH to a Chromium
executable. All output is local to dist/tour-review.
"""
from pathlib import Path
import hashlib
import json
import math
import os
import subprocess
import re

from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parents[2]
out = root / 'dist/tour-review'
study = Path(os.environ['KIT']).resolve()
if study.is_dir():
    study /= 'Bellotto-Tour-Study.html'
demo = root / 'dist/tour.html'
desktop = dict(width=1440, height=900)
portrait = dict(width=390, height=844)
# Camera controls from the supplied study, in unit metres. Only used here.
poses = {
    'living': ('l0-s0', [3.24, 9.2, 1.56], [1.14, 7.47, .79]),
    'dining': ('l0-s1', [3.89, 6.53, 1.5], [5.40, 8.05, .95]),
    'kitchen': ('l0-s2', [10.06, 6.33, 1.56], [8.05, 9, .98]),
    'bedroom': ('l0-n0', [2.46, 3.8, 1.47], [1.16, 1.3, .8]),
}


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def capture(page, name, canvas=False):
    page.evaluate('() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))')
    target = page.locator('canvas') if canvas else page
    path = out / (name + '.png')
    target.screenshot(path=path, animations='disabled')
    assert path.stat().st_size > 2000, name
    print(name, flush=True)


def sheet(name, images, cols):
    subprocess.run(['magick', 'montage', *(str(out / (n + '.png')) for n in images),
                    '-tile', f'{cols}x', '-geometry', '480x300+3+3',
                    '-background', '#f3eddf', str(out / (name + '.png'))], check=True)
    return images


def run(browser):
    meta = dict(browser=browser.version, study=digest(study), demo=digest(demo), dpr=1,
                commit=subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root,
                                               text=True).strip())
    errors = []
    page = browser.new_page(viewport=desktop, device_scale_factor=1, reduced_motion='reduce')
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(study.as_uri())
    page.add_style_tag(content='main > :not(canvas) {visibility:hidden!important}')
    page.locator('canvas').wait_for()
    width, height = page.locator('canvas').evaluate('(c)=>[c.clientWidth,c.clientHeight]')
    meta['canvas'] = [width, height]
    assert page.locator('canvas').evaluate("(c)=>!!c.getContext('webgl2')")
    for i, name in enumerate(poses, 1):
        page.keyboard.press(str(i))
        assert page.locator('nav button').nth(i).get_attribute('aria-pressed') == 'true'
        capture(page, 'study-' + name, True)

    page.goto(demo.as_uri() + '#birch')
    page.wait_for_function('()=>!!window.tourReview')
    assert page.evaluate('tourReview.viewer.getState().backend') == 'webgl2'
    scope = page.evaluate('tourReview.plan.scopes.find(s=>!s.exterior)')
    model = page.evaluate('JSON.stringify(tourReview.plan.document)')
    meta['model'] = hashlib.sha256(model.encode()).hexdigest()
    canonical = subprocess.check_output(['node', '--input-type=module', '-e',
        "import {residence} from './examples/spatial.mjs';"
        "import {compileTour} from './src/tour/tour.js';"
        "process.stdout.write(JSON.stringify(compileTour(residence()).document))"], cwd=root)
    assert hashlib.sha256(canonical).hexdigest() == meta['model'], 'Emitted Birch model drift'
    assert meta['study']=='e90551f90acb6ebc617dd5f51d6c814975ae030fc1b13f75c40f48cd24238130'
    angle = math.radians(scope['angle'])
    ox, oy, oz = scope['origin']

    def world(p):
        x, y, z = p
        return [ox + math.cos(angle)*x - math.sin(angle)*y,
                oy + math.sin(angle)*x + math.cos(angle)*y, oz + z]

    def go(name):
        page.evaluate('id=>tourReview.viewer.goTo(id)', scope['prefix'] + poses[name][0])
        assert page.evaluate('tourReview.viewer.getState().mode') != 'overview', name

    def review(name, eye, target, fov, render_pass='beauty'):
        pose = dict(eye=world(eye), target=world(target), fov=fov)
        page.evaluate('([p,k])=>tourReview.viewer.review(p,k)', [pose, render_pass])
        meta.setdefault('poses', {})[name] = dict(pose=pose, renderPass=render_pass)
        capture(page, name, True)

    capture(page, 'overview')
    page.evaluate("tourReview.viewer.goTo('overview')")
    capture(page, 'birch-street')
    page.evaluate("tourReview.viewer.goTo(tourReview.plan.initial)")
    for name in poses:
        go(name)
        capture(page, 'generated-' + name)
    page.set_viewport_size(portrait)
    go('living')
    capture(page, 'mobile-living')
    page.set_viewport_size(dict(width=844, height=390))
    capture(page, 'landscape-living')
    page.set_viewport_size(desktop)
    page.locator('main').evaluate('(m, [w,h])=>Object.assign(m.style,'
                                  '{width:w+"px",height:h+"px"})', [width, height])
    page.locator('canvas').evaluate("""c=>{
        const s=document.createElement('style')
        s.textContent='.frame > :not(canvas) {visibility:hidden!important}'
        c.getRootNode().append(s)
    }""")
    page.wait_for_function("""([w,h])=>{
        const c=document.querySelector('main > div').shadowRoot.querySelector('canvas')
        return c.clientWidth===w && c.clientHeight===h
    }""", arg=[width, height])
    page.locator('#house').evaluate('e=>e.hidden=true')
    # The study lens scales clip-space Y. Match vertical FOV, not horizontal.
    lens = min(1.46, max(.82, 1.13 * width / height / 1.53))
    fov = math.degrees(2 * math.atan(1 / lens))
    page.evaluate("tourReview.viewer.setLighting('day')")
    for name, (_, eye, target) in poses.items():
        go(name)
        review('matched-' + name, eye, target, fov)
    review('glazing', [5.4,8.5,1.36], [5.95,10,1.42], 55)
    go('living')
    review('junction', [2.41,6.45,1.46], [2.2,5.775,2.0], 56)
    _, eye, target = poses['living']
    review('seated', [2.88, 9.21, 1.04], [1.58, 7.83, .55], 56)
    review('sofa-close', [2.44, 9.14, .78], [1.73, 7.9, .49], 48)
    for k in ['silhouette', 'albedo', 'normal', 'light', 'beauty']:
        review('living-' + k, eye, target, fov, k)
    for light in ['dusk', 'night']:
        page.evaluate('k=>tourReview.viewer.setLighting(k)', light)
        review('living-' + light, eye, target, fov)
    page.evaluate("tourReview.viewer.setLighting('day')")
    review('repeat', eye, target, fov)
    result = subprocess.run(['magick','compare','-metric','RMSE',str(out/'living-beauty.png'),
                             str(out/'repeat.png'),'null:'], capture_output=True,text=True)
    rmse=float(re.search(r'\(([0-9.eE+-]+)\)',result.stderr).group(1))
    assert rmse < 0.015, result.stderr
    meta['repeatRmse'] = rmse
    page.set_viewport_size(desktop)
    page.goto(demo.as_uri())
    page.reload()
    page.locator('.enter').wait_for()
    capture(page,'juniper')
    page.click('[data-light="dusk"]')
    capture(page,'juniper-dusk')
    page.click('[data-light="day"]')
    page.click('.enter')
    capture(page,'dollhouse')
    interior = []
    for i in range(1,9):
        page.select_option('.rooms',index=i)
        name='j'+str(i)
        capture(page,name)
        interior.append(name)
    page.goto(demo.as_uri()+'#studio')
    page.reload()
    page.click('.enter')
    capture(page,'studio')
    assert not errors, errors
    meta['sheets'] = {
        'showcase': sheet('showcase', ['juniper','juniper-dusk','dollhouse']+interior+['studio'],3),
        'details': sheet('details',['sofa-close','glazing','junction'],3),
        'matched': sheet('matched', [t + '-' + n for n in poses for t in ('study', 'matched')], 2),
        'passes': sheet('passes', ['living-'+s for s in
                                   ('silhouette', 'albedo', 'normal', 'light', 'beauty', 'dusk', 'night')]
                         + ['sofa-close', 'seated'], 3),
        'generated': sheet('generated', ['overview'] + ['generated-' + n for n in poses]
                           + ['mobile-living', 'landscape-living'], 3),
    }
    (out / 'review.json').write_text(json.dumps(meta, indent=2) + '\n')


if __name__ == '__main__':
    out.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),
                                    args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
        try:
            run(browser)
        finally:
            browser.close()
