"""Browser acceptance for the emitted standalone demo. Run from repository root."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

out = Path('dist/tour-review')
out.mkdir(exist_ok=True, parents=True)
url = Path('dist/tour.html').resolve().as_uri()


def run(browser):
    errors, requests, result = [], [], {}
    page = browser.new_page(viewport=dict(width=960, height=610))
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url) if r.url.startswith('http') else None)
    page.set_default_timeout(16000)
    page.goto(url+'#birch')
    page.wait_for_function('!!window.tourReview')
    page.evaluate("""() => {
      const {viewer, plan} = tourReview
      const {prefix} = plan.scopes[1]
      Object.assign(window,{viewer,plan,living:prefix+'l0-s0',dining:prefix+'l0-s1',events:[]})
      viewer.subscribe(e=>events.push(e.type))
    }""")
    state = lambda: page.evaluate('viewer.getState()')
    assert state()['backend'] == 'webgl2'
    page.click('.enter')
    assert state()['stop'] == page.evaluate('living')
    page.evaluate('() => {window.first=viewer.goTo(dining)}')
    page.wait_for_function('''()=>{const p=viewer.getState().pose.eye;
       return Math.hypot(...plan.stops.find(s=>s.id===living).eye.map((x,i)=>x-p[i]))>.48}''')
    during = state()
    assert during['transition'] and during['transfer'] == 'walk', during
    assert page.evaluate('''() => {
       const eye=viewer.getState().pose.eye
       window.second=viewer.goTo(living)
       return viewer.getState().pose.eye.every((x,i)=>x===eye[i])
    }''')
    assert page.evaluate('first') is False
    assert page.evaluate('second') is True
    assert state()['stop'] == page.evaluate('living')
    result['reversal'] = page.evaluate('events.slice()')
    page.click('.walk')
    before = state()
    assert before['mode'] == 'walk'
    page.keyboard.press('ArrowLeft')
    page.keyboard.press('s')
    assert state()['pose']['eye'] != before['pose']['eye']
    page.keyboard.press('p')
    assert state()['mode'] == 'plan'
    page.keyboard.press('Escape')
    assert state()['mode'] == 'walk'
    page.emulate_media(reduced_motion='reduce')
    page.evaluate('viewer.goTo(dining)')
    assert state()['transition'] is None
    page.evaluate('viewer.setMode("plan")')
    page.locator('.objects').focus()
    page.select_option('.objects', index=1)
    item = state()['selection']
    assert page.locator('.detail').is_visible()
    page.keyboard.press('Escape')
    assert page.locator('.detail').is_hidden()
    assert page.locator('.objects').evaluate('(e)=>e.getRootNode().activeElement===e')
    page.click('.plan')
    assert state()['selection'] == item
    for i in [2,3,1]:
        page.select_option('.switch', index=i)
        assert state()['scope'] == page.evaluate('i=>plan.scopes[i].id',i)
    page.evaluate('viewer.goTo(living)')
    page.emulate_media(reduced_motion='no-preference')
    page.evaluate('() => {window.final=viewer.goTo(dining);viewer.destroy()}')
    assert page.evaluate('final') is False
    assert not page.locator('canvas').count()
    page.goto(url)
    page.reload()
    page.emulate_media(reduced_motion='reduce')
    page.click('.enter')
    page.click('.enter')
    for w,h in [(390,844),(844,390),(1440,900)]:
        page.set_viewport_size(dict(width=w,height=h))
        page.wait_for_function('''()=>{const c=document.querySelector('main > div').shadowRoot.querySelector('canvas')
           return c.width===innerWidth && c.height===innerHeight}''')
        page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))')
        clipped = page.locator('button:visible,select:visible').evaluate_all("""list=>list.filter(el=>{
           const r=el.getBoundingClientRect()
           return r.x<0||r.right>innerWidth||r.y<0||r.bottom>innerHeight
        }).map(el=>el.outerHTML.slice(0,80))""")
        assert not clipped,clipped
        page.screenshot(path=out/f'juniper-{w}.png')
    page.locator('.marker').first.click()
    assert page.locator('.detail').is_visible()
    page.keyboard.press('Escape')
    page.click('.plan')
    page.screenshot(path=out/'juniper-plan.png')
    assert not requests and not errors, (errors,requests)
    result.update(errors=errors, requests=requests, selection=item, browser=browser.version)
    return result


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),
            args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
        result = run(browser)
        print(result)
        (out/'interaction.json').write_text(json.dumps(result, indent=2)+'\n')
        browser.close()
