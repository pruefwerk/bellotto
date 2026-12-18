"""Check actual workflows and DOM output of the standalone workbench."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from xml.etree import ElementTree as ET
import json,os,traceback
root=Path(__file__).resolve().parents[2]/'dist'
out=root/'reports'
def download(p,key):
 with p.expect_download(timeout=10000) as event:p.click('#'+key)
 return Path(event.value.path()).read_bytes()
def audit(p):
 return p.evaluate("""async()=>{
  const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})
  return {version:axe.version,passed:r.passes.length,manual:r.incomplete.map(x=>x.id),overflow:document.documentElement.scrollWidth>innerWidth,violations:r.violations.map(v=>({id:v.id,impact:v.impact,count:v.nodes.length,examples:v.nodes.slice(0,3).map(n=>[n.target,n.failureSummary])}))}
 }""")
def run(p,row):
 p.goto((root/'workbench.html').as_uri())
 p.wait_for_selector('#drawing svg')
 assert p.inner_text('#area')=='226.1' and p.inner_text('#refs')=='3'
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 do_audit=row['engine']=='chromium'
 if do_audit:
  p.add_script_tag(path=os.environ['AXE_PATH'])
  row['initial']=audit(p)
  if row['width']==1440:p.screenshot(path=str(out/'editor.png'))
 p.click('#openUnitView')
 def detail():
  ids=p.locator('#unitDrawing [data-attachments]').evaluate_all('(nodes)=>nodes.map(n=>n.dataset.attachments).sort()')
  assert ids==['B1','K1','L1'],ids
  return ids
 row['inherited']=detail()
 if do_audit:
  row['unit']=audit(p)
  assert not row['unit']['violations'] and not row['unit']['overflow'],row['unit']
  if row['width']==1440:p.screenshot(path=str(out/'apartment-detail.png'))
 p.locator('#unitDrawing [data-attachments="L1"]').click()
 assert 'Living room' in p.inner_text('#unitInfo')
 p.select_option('#unitMode','isometric')
 detail()
 p.locator('#unitDrawing [data-attachments="K1"]').press('Enter')
 assert 'Kitchen' in p.inner_text('#unitInfo')
 data=json.loads(download(p,'unitSave'))
 assert len(data['attachments'])==3 and data['attachments'][0]['anchor']['element']=='l0-s0'
 assert download(p,'unitSVG').count(b'data-attachments=')==3
 p.click('#leaveUnit')
 p.click('[data-view="floor"]')
 assert p.locator('[data-handle]').count()==1
 p.fill('#x','-100');p.click('#apply')
 assert p.is_disabled('#undo') and p.locator('#status.bad').count()
 p.fill('#x','1');p.click('#apply')
 assert p.inner_text('#rev')=='Revision 1',p.inner_text('#status')
 p.click('#undo');p.click('#redo')
 for view in ('section','cutaway','exploded','site','apartment'):
  p.click('[data-view="'+view+'"]')
  assert p.locator('#drawing svg polygon').count()>5
 p.select_option('#tool','mount')
 p.fill('#x','6.7');p.click('#apply')
 assert p.inner_text('#rev')=='Revision 4',p.inner_text('#status')
 data=download(p,'save')
 assert json.loads(data)['buildings'][0]['wings'][0]['mounts'][0]['x']==6.7
 svg=download(p,'export')
 assert ET.fromstring(svg).tag=='{http://www.w3.org/2000/svg}svg' and b'data-mount="array"' in svg
 p.click('#trace');p.click('#preview')
 assert p.inner_text('#scanReport').startswith('4 rooms'),p.inner_text('#scanReport')
 if do_audit:
  row['dialog']=audit(p)
  if row['width']==1440:p.screenshot(path=str(out/'scan.png'))
 p.fill('#metres','0');p.click('#preview');assert p.is_disabled('#adopt')
 p.fill('#metres','5');p.click('#preview');p.click('#adopt')
 assert p.inner_text('#name')=='Traced plan'
 assert p.locator('[data-handle]').count()==1
 p.fill('#x','0.8');p.click('#apply')
 assert not p.is_disabled('#undo'),p.inner_text('#status')
 row['tracedArea']=p.inner_text('#area')
 p.set_input_files('#file',{'name':'project.json','mimeType':'application/json','buffer':data})
 p.wait_for_function("document.querySelector('#name').textContent==='Birch Court'")
 assert json.loads(download(p,'save'))==json.loads(data)
 p.click('#relocation summary')
 p.click('#checkMove')
 assert '3 references' in p.inner_text('#impact'),p.inner_text('#impact')
 if row['width']==1440:assert b'LWPOLYLINE' in download(p,'dxf')
 p.click('#transfer')
 assert p.input_value('#wing')=='cedar/w0' and p.inner_text('#refs')=='3'
 p.click('#openUnitView')
 row['afterTransfer']=detail()
 p.click('#leaveUnit')
 p.click('#undo')
 assert p.inner_text('#refs')=='0'
 p.click('#redo')
 assert p.inner_text('#refs')=='3'
 if row['width']==1440:
  p.set_input_files('#file',{'name':'bad.json','mimeType':'application/json','buffer':b'{}'})
  p.wait_for_selector('#status.bad')
  assert p.inner_text('#name')=='Birch Court'
 p.set_input_files('#file',{'name':'project.json','mimeType':'application/json','buffer':data})
 p.wait_for_function("document.querySelector('#name').textContent==='Birch Court'")
 p.wait_for_function("document.querySelector('#wing').value==='birch/w0' && document.querySelector('#rev').textContent==='Revision 0'")
 p.select_option('#tool','fixture')
 p.click('[data-view="floor"]')
 old=float(p.input_value('#x'))
 p.locator('[data-handle]').press('ArrowRight')
 assert abs(float(p.input_value('#x'))-old-.05)<.00001,p.inner_text('#status')
 assert p.evaluate("document.activeElement.hasAttribute('data-handle')")
 p.click('#undo')
 assert float(p.input_value('#x'))==old
 p.fill('#x','')
 p.press('#x','Enter')
 assert p.locator('#status.bad').count()
 p.press('#x','Escape')
 assert float(p.input_value('#x'))==old
 row['keyboard']=True
 p.click('[data-view="site"]')
 assert p.input_value('#tool')=='building'
 assert p.evaluate("""() => {
  const boxes = (id) => [...document.querySelectorAll('#drawing [data-site-position="'+id+'"]')].map(e=>e.getBBox())
  const birch = boxes('birch'), cedar = boxes('cedar')
  return birch.length && cedar.length && Math.max(...birch.map(b=>b.x+b.width)) < Math.min(...cedar.map(b=>b.x))
 }""")
 p.get_by_role('button',name='Edit position of Cedar House').press('Enter')
 assert p.input_value('#wing')=='cedar/w0'
 assert p.inner_text('#heading')=='Cedar House'
 original=json.loads(download(p,'save'))
 start=float(p.input_value('#x'))
 p.fill('#x',str(start+2));p.fill('#angle','15');p.click('#apply')
 assert p.inner_text('#status')=='Building position updated · Cedar House'
 moved=json.loads(download(p,'save'))
 assert moved['buildings'][0]==original['buildings'][0]
 assert moved['buildings'][1]['x']==start+2 and moved['buildings'][1]['rotation']==15
 p.click('#undo')
 assert float(p.input_value('#x'))==start
 p.click('#redo')
 assert float(p.input_value('#x'))==start+2
 p.select_option('#wing','birch/w0')
 p.select_option('#tool','fixture')
 assert p.locator('[data-view="floor"][aria-pressed="true"]').count()==1
 assert p.locator('#drawing [data-handle]').count()==1
 row['sitePlacement']=True
 row['downloadBytes']=len(data)
 assert not row['errors']
rows=[]
with sync_playwright() as pw:
 for name in ['chromium','firefox','webkit']:
    options={} if name!='chromium' else dict(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
    b=getattr(pw,name).launch(**options)
    for width in [1440,320,390]:
        row={'engine':name,'version':b.version,'width':width,'errors':[]}
        p=b.new_page(viewport={'width':width,'height':940},accept_downloads=True)
        p.set_default_timeout(25000)
        p.on('pageerror',lambda e: row['errors'].append(str(e)))
        try:
            run(p,row);row['passed']=True
        except Exception as e:
            traceback.print_exc(limit=3);row.update(passed=False,error=str(e)[:250])
        finally:p.close()
        rows.append(row)
        print(name,width,row['passed'],row['errors'],flush=True)
        (out/'workbench.json').write_text(json.dumps(rows,indent=2))
    b.close()
assert len(rows)==9 and all(r['passed'] for r in rows)
assert all(not r[s]['violations'] and not r[s]['overflow'] for r in rows if r['engine']=='chromium' for s in ['initial','dialog'])
