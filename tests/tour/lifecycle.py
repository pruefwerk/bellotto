"""Run offline and local HTTP acceptance, real GL loss and viewer lifecycle tests."""
import json
import os
from threading import Thread
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from performance import Modules, sources, out, root


class Demo(Modules):
    def do_GET(self):
        if self.path != '/tour.html':
            return super().do_GET()
        body=(root/'dist/tour.html').read_bytes()
        self.send_response(200)
        self.send_header('Content-Type','text/html;charset=utf-8')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def engine(browser,url):
    page = browser.new_page(viewport=dict(width=844,height=390), reduced_motion='reduce')
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url) if r.url.split('#')[0]!=url.split('#')[0] else None)
    page.goto(url)
    page.wait_for_function('!!window.tourReview')
    page.click('.enter')
    state = page.evaluate('tourReview.viewer.getState()')
    assert state['stop'].endswith('/unit/l0-s0'), state
    if state['backend']=='webgl2':
        page.click('.plan')
    assert page.locator('.map svg [data-room]').count() == 10
    page.select_option('.rooms', index=1)
    assert not errors and not requests,(errors,requests)
    page.close()
    return dict(version=browser.version, backend=state['backend'], reason=state.get('reason'),
                requests=requests, errors=errors)


def exercise(browser, url):
    page=browser.new_page(viewport=dict(width=960,height=620),device_scale_factor=2)
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto(url)
    data=page.evaluate("""async () => {
    const {createTourViewer,compileTour}=await import('/src/tour/tour.js')
    const {apartment,createScene,createViewer,createMarkerChannel}=await import('/src/index.js')
    const {residence}=await import('/examples/spatial.mjs')
    const host=()=>{const el=document.createElement('div')
      Object.assign(el.style,{position:'absolute',inset:'0',width:'390px',height:'260px'})
      document.body.append(el);return el}
    const check=(v,s)=>{if(!v)throw Error(s)}
    function rejects(fn){try{fn()}catch{ return } throw Error('Expected rejection')}
    const raf=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    const report={cycles:0,loss:false}
    const model=residence(), [a,b]=Object.keys(model.interiors), prefix=a+'/unit/'
    const scene=createScene(model), markerChannel=createMarkerChannel(scene)
    const site= createViewer(host(),scene,{markerChannel,aggregate:'individual'})
    const opened=scene.openApartment(a)
    const child=createViewer(host(),opened,{markerChannel,aggregate:'individual'})
    const h=host(), k=host()
    const plan=compileTour(model,{apartment:a})
    const t=createTourViewer(h,plan,{markerChannel,quality:'low'})
    const u=createTourViewer(k,scene.openApartment(b),{markerChannel,quality:'low'})
    const state=()=>t.getState(),stats=()=>state().stats
    const canvas=h.firstChild.shadowRoot.querySelector('canvas')
    await raf()
    check(canvas.width===780&&canvas.height===520,'DPR 2')
    check(state().backend==='webgl2',state().reason)
    await t.goTo(prefix+'l0-s0')
    await raf()
    const eye=JSON.stringify(state().pose),start=stats()
    const bState=JSON.stringify(u.getState().markers)
    check(markerChannel.stats().subscribers===4,'shared subscription count')
    for(let i=0;i<1000;i++)
      markerChannel.patchMarkers([{attachment:'L1',text:'Value '+i,fill:'#244638'}])
    await raf()
    const after=stats()
    report.burst={updates:markerChannel.stats().revision,builds:after.builds-start.builds,
      uploads:after.uploads-start.uploads,bytes:after.uploadBytes-start.uploadBytes,
      revision:markerChannel.stats().revision,retained:markerChannel.get('L1')}
    check(!report.burst.builds&&!report.burst.uploads&&!report.burst.bytes,'architecture changed')
    check(eye===JSON.stringify(state().pose)&&state().selection===prefix+'l0-s0','camera changed')
    check(child.exportSVG().includes('Value 999')&&site.exportSVG().includes('Value 999'),'SVG retention')
    check(bState===JSON.stringify(u.getState().markers),'leak to B')
    rejects(()=>markerChannel.patchMarkers([{attachment:'L1',text:'wrong'},{attachment:'missing',text:'z'}]))
    const trip=t.goTo(prefix+'l0-s1')
    markerChannel.patchMarkers([{attachment:'K1',text:'Maintenance'}])
    check(state().transition,'transition interrupted')
    t.setMode('plan');check(!(await trip),'cancellation')
    t.setLighting('dusk')
    await t.goTo('floor/'+b+'/unit/l0')
    check(!state().markers.some(m=>m.attachment==='L1'),'wrong scope')
    await t.goTo(prefix+'l0-s0')
    check(state().markers.some(m=>m.text==='Value 999')&&state().markers.some(m=>m.text==='Maintenance'),'marker persistence')
    check(state().lighting==='dusk','lighting')
    rejects(()=>t.replace(model,{expectedRevision:1}))
    rejects(()=>t.replace(model,{overrides:{unknown:{}}}))
    const stale=structuredClone(plan)
    stale.stops[0].eye[0]+=2
    rejects(()=>t.replace(stale))
    const invalid=structuredClone(model)
    invalid.attachments[0].object='Different mapping'
    rejects(()=>t.replace(invalid))
    check(state().revision===0&&state().stop===prefix+'l0-s0'&&markerChannel.stats().subscribers===4,'bad replacement damaged state')
    const edit=structuredClone(model)
    const f=edit.interiors[a].levels[0].spaces.flatMap(r=>r.items).find(i=>i.kind==='sofa')
    f.width*=.95
    const beforeEdit=stats()
    t.replace(edit,{expectedRevision:0})
    const edited=stats()
    report.edit=Object.fromEntries(['fixtureHits','fixtureBuilds','builds','uploads','uploadBytes'].map(k=>[k,edited[k]-beforeEdit[k]]))
    check(report.edit.fixtureBuilds===1&&report.edit.fixtureHits>0,'item cache')
    check(state().revision===1&&state().markers.some(m=>m.text==='Value 999'),'replacement')
    edit.name='Name only'
    t.replace(edit,{expectedRevision:1})
    check(stats().builds===edited.builds&&stats().uploads===edited.uploads,'metadata rebuild')
    const ext=canvas.getContext('webgl2').getExtension('WEBGL_lose_context')
    if(ext){
      const signal=event=>new Promise((resolve,reject)=>{
       const id=setTimeout(()=>reject(Error(event+' timeout')),8000)
       canvas.addEventListener(event,()=>{clearTimeout(id);resolve()},{once:true})})
      const lost=signal('webglcontextlost')
      ext.loseContext();await lost;await raf()
      check(state().backend==='svg'&&state().mode==='plan'&&h.firstChild.shadowRoot.querySelector('.map svg'),'loss fallback')
      const restored=signal('webglcontextrestored')
      ext.restoreContext();await restored;await raf()
      check(state().backend==='webgl2'&&state().stop===prefix+'l0-s0','restore')
      report.loss=true
    }
    const beforeIdle=stats().frames
    await raf();await raf()
    check(beforeIdle===stats().frames,'idle rendering')
    t.destroy();t.destroy();u.destroy();site.destroy();child.destroy()
    check(!stats().bytes&&!stats().gpuBytes&&!stats().cacheBytes&&!markerChannel.stats().subscribers,'leaked resources')
    const cancelled=new Set()
    const native=EventTarget.prototype.addEventListener
    EventTarget.prototype.addEventListener=function(type,listener,opts){
      if(opts?.signal)cancelled.add(opts.signal)
      return native.apply(this,arguments)
    }
    for(let i=0;i<20;i++){
     const v=createTourViewer(h,opened,{quality:'low',markerChannel,reducedMotion:true})
     await v.goTo('l0-s0')
     check(v.getState().stats.uploads>0,'missing upload')
     v.destroy()
     await raf()
     check(!markerChannel.stats().subscribers&&!v.getState().stats.gpuBytes&&!h.firstChild,'cycle leak')
     report.cycles++
    }
    EventTarget.prototype.addEventListener=native
    report.activeListenerScopes=[...cancelled].filter(s=>!s.aborted).length
    check(!report.activeListenerScopes,'uncancelled listener')
    markerChannel.destroy()
    h.style.width='0'
    const v=createTourViewer(h,apartment('studio'))
    check(!v.getState().stats.uploads,'zero host upload')
    h.style.width='420px'
    await raf();await raf()
    check(v.getState().stats.uploads===1,'resize recovery')
    const beforeHide=v.getState().stats.frames
    h.style.transform='translateY(2000px)'
    await raf();await raf()
    v.setLighting('night')
    await raf()
    check(v.getState().stats.frames===beforeHide,'offscreen work')
    h.style.transform=''
    await raf();await raf()
    check(v.getState().stats.frames>beforeHide,'resume')
    v.destroy()
    const studio=apartment('studio')
    const living=studio.levels[0].spaces.find(r=>r.kind==='living')
    const fixture=living.items[0].id
    const fallback=createTourViewer(h,studio,{webgl:false,annotations:[
      {element:fixture,title:'Sample',photo:{src:'data:image/png;base64,AAAA',alt:'Local photo unavailable'}}
    ]})
    await fallback.goTo('l0-n0')
    check(fallback.getState().backend==='svg'&&fallback.getState().reason&&
      h.firstChild.shadowRoot.querySelector('.map svg [data-room]'),'forced fallback')
    fallback.select(fixture)
    await raf();await raf()
    const detail=h.firstChild.shadowRoot.querySelector('.detail')
    check(detail.textContent.includes('Local photo unavailable'),'missing photo recovery')
    detail.querySelector('button').click()
    await fallback.goTo('l0-hall')
    check(fallback.getState().stop==='l0-hall','navigation after missing image')
    report.fallback=fallback.getState().reason
    fallback.destroy()
    const source=WebGL2RenderingContext.prototype.shaderSource
    WebGL2RenderingContext.prototype.shaderSource=function(s){source.call(this,s,'invalid')}
    const fail=createTourViewer(h,apartment('studio'))
    check(fail.getState().backend==='svg'&&h.firstChild.shadowRoot.querySelector('.map svg'),'bad shader')
    fail.destroy()
    WebGL2RenderingContext.prototype.shaderSource=source
    report.shaderFailure=true
    return report
    }""")
    assert not errors, errors
    page.close()
    return data


if __name__=='__main__':
    out.mkdir(exist_ok=True,parents=True)
    data={}
    with ThreadingHTTPServer(('127.0.0.1',0), Demo) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever,daemon=True).start()
        url=f'http://127.0.0.1:{server.server_port}/'
        file=(root/'dist/tour.html').as_uri()+'#birch'
        chromium=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),
                      args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
        data['chromium']=engine(chromium,file)
        data['served']=engine(chromium,url+'tour.html#birch')
        print(data,flush=True)
        data['lifecycle']=exercise(chromium,url)
        print(data['lifecycle'],flush=True)
        chromium.close()
        webkit=pw.webkit.launch()
        data['webkit']=engine(webkit,file)
        webkit.close()
        server.shutdown()
    print(data['webkit'])
    (out/'lifecycle.json').write_text(json.dumps(data,indent=2)+'\n')
