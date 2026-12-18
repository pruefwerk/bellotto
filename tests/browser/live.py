"""Simultaneous site, plan, interior and unrelated apartment in real browsers."""
from pathlib import Path
import tempfile,os,json
from playwright.sync_api import sync_playwright
out=Path(__file__).resolve().parents[2]/'dist'/'reports'
root=out.parent
stress="""async()=>{
 const {lib,initial}=window.lab,site=lib.createScene(initial),keys=Object.keys(initial.interiors)
 const channel=lib.createMarkerChannel(site),opts={markerChannel:channel,aggregate:'individual'}
 const unit=site.openApartment(keys[0]),other=site.openApartment(keys[1])
 const hosts=Array.from({length:5},()=>document.body.appendChild(document.createElement('div')))
 const viewers=[lib.createViewer(hosts[0],site,opts),lib.createViewer(hosts[1],unit,{...opts,view:'floor'}),
  lib.createViewer(hosts[2],unit,{...opts,view:'isometric'}),lib.createViewer(hosts[3],other,opts)]
 const get=(i,id)=>hosts[i].querySelector('[data-attachments="'+id+'"]')
 const architecture=hosts.map(h=>h.querySelector('[data-render-layer="architecture"]'))
 const observers=architecture.slice(0,4).map(n=>{const o=new MutationObserver(()=>{});o.observe(n,{subtree:true,attributes:true,childList:true,characterData:true});return o})
 const sibling=get(1,'K1'),before=other.projectionStats()
 const check=(v,m)=>{if(!v)throw Error(m)}
 get(1,'L1').focus()
 for(let i=0;i<1000;i++)channel.patchMarkers([{attachment:'L1',text:(i%40)+'°',fill:i%2?'#00594a':'#a62151'}])
 const counts=viewers.map(v=>v.stats()),builds=unit.projectionStats()
 check(counts.every(s=>s.baseCommits===1),'geometry committed again')
 check(counts.slice(0,3).every(s=>s.sparseCommits===1000),'expected sparse updates')
 check(counts[3].overlayCommits===1&&before.reuses===other.projectionStats().reuses,'other apartment changed')
 check(builds.builds===2,'camera cache miss')
 check(sibling===get(1,'K1')&&document.activeElement===get(1,'L1'),'focus or sibling lost')
 check(observers.every(o=>!o.takeRecords().length),'mutated architecture')
 viewers[0].patchMarkers([{attachment:'L1',fill:'#b41026'}])
 viewers[2].patchMarkers([{attachment:'L1',text:'28°'}])
 for(const i of [0,1,2])check(get(i,'L1').querySelector('text').textContent==='28°'&&get(i,'L1').querySelector('circle').getAttribute('fill')==='#b41026','two-way propagation')
 const labels=unit.document().overlays.map(o=>({...o,type:'label'}))
 viewers[1].queueOverlays(labels)
 channel.patchMarkers([{attachment:'L1',text:'23.4 °C'}])
 await new Promise(resolve=>requestAnimationFrame(resolve))
 check(get(1,'L1').querySelector('text').textContent==='23.4 °C','queued presentation stale')
 check(viewers[1].exportSVG().includes('23.4 °C'),'export stale')
 check(viewers[1].stats().baseCommits===1,'label rebuilt base')
 const late=lib.createViewer(hosts[4],unit,{...opts,overlays:labels})
 check(get(4,'L1').querySelector('text').textContent==='23.4 °C','late mount')
 late.setScene(other)
 const snapshot=late.stats().overlayCommits
 channel.patchMarkers([{attachment:'L1',text:'12°'}])
 check(late.stats().overlayCommits===snapshot&&!get(4,'L1'),'scene change leaked')
 late.destroy()
 for(const v of viewers)v.destroy()
 check(channel.stats().subscribers===0,'leaked viewer')
 channel.destroy()
 return {counts,builds,mutations:0,late:true,focus:true,unsubscribed:true}
}"""
rows=[]
with tempfile.TemporaryDirectory() as temp,sync_playwright() as pw:
 path=Path(temp)/'test.html'
 path.write_text((root/'workbench.html').read_text().replace('</script></body>',"window.lab={lib,initial};</script></body>"))
 for name in ['chromium','firefox','webkit']:
  b=getattr(pw,name).launch(**({'executable_path':os.environ['CHROMIUM_PATH'],'args':['--no-sandbox']} if name=='chromium' else {}))
  p=b.new_page(viewport={'width':1400,'height':920})
  p.set_default_timeout(10000)
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(path.as_uri())
  row={'browser':name,'stress':p.evaluate(stress),'errors':errors}
  p.goto((root/'live-devices.html').as_uri())
  assert p.locator('#house [data-attachments]').count()==9 and p.locator('#flat [data-attachments]').count()==3
  if name=='chromium':
   p.screenshot(path=str(out/'live.png'))
   p.add_script_tag(path=os.environ['AXE_PATH'])
   row['violations']=p.evaluate("""async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return r.violations.map(v=>[v.id,v.nodes[0].target,v.nodes[0].failureSummary])}""")
   print(row['violations'],flush=True)
  p.fill('#value','24.7')
  p.select_option('#status','Warning')
  p.click('#send')
  for host in ['house','flat']:
   assert '24.7' in p.locator('#'+host+' [data-attachments="L1"] text').text_content()
   assert 'Geometry builds 1' in p.inner_text('#'+host+'Stats')
  p.click('#interior')
  p.select_option('#unit',index=1)
  p.click('#play')
  p.wait_for_function("document.querySelector('#houseStats').textContent.includes('updates 2')")
  p.click('#play')
  p.select_option('#unit',index=0)
  assert 'L1' in p.locator('#flat [data-attachments="L1"] text').text_content()
  p.set_viewport_size({'width':360,'height':820})
  assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
  assert not errors,errors
  print(name,'passed',flush=True)
  rows.append(row)
  b.close()
(out/'live.json').write_text(json.dumps(rows,indent=2))
assert not rows[0]['violations']
