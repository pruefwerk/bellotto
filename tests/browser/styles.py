"""Verify comparison controls, exports and live work orders in three engines."""
import os,json,hashlib
from pathlib import Path
from playwright.sync_api import sync_playwright
from xml.etree import ElementTree as ET
out=Path(__file__).resolve().parents[2]/'dist'/'reports'
root=out.parent
def sha(data): return hashlib.sha256(data).hexdigest()
def download(p,selector):
 # Pace the paired exports across all 17 styles. Chromium can drop downloads
 # during bursts of synthetic clicks without raising a page error.
 with p.expect_download(timeout=30000) as event:
  p.click(selector,delay=150 if p.context.browser.browser_type.name=='chromium' else 0)
 value=Path(event.value.path()).read_bytes()
 assert ET.fromstring(value).tag=='{http://www.w3.org/2000/svg}svg'
 assert b'Assigned' in value and b'<script' not in value
 return sha(value)
rows=[]
with sync_playwright() as pw:
 for name in ['chromium','firefox','webkit']:
  b=getattr(pw,name).launch(**({'executable_path':os.environ['CHROMIUM_PATH'],'args':['--no-sandbox']} if name=='chromium' else {}))
  for width in [1380,360]:
   p=b.new_page(viewport={'width':width,'height':940},accept_downloads=True)
   errors=[]
   p.on('pageerror',lambda e: errors.append(str(e)))
   p.set_default_timeout(45000)
   p.goto((root/'styles.html').as_uri())
   p.wait_for_selector('#house svg')
   row={'engine':name,'width':width,'exports':{},'errors':errors,'audit':[]}
   if name=='chromium':
    p.add_script_tag(path=os.environ['AXE_PATH'])
    if width>1000:p.screenshot(path=str(out/'comparison.png'))
   p.check('#show')
   p.select_option('#status','Assigned')
   def signature():
    return p.evaluate("""()=>['house','unit'].map(id=>{
     const node=document.querySelector('#'+id+' [data-attachments="ticket42"]')
     return [node.querySelector('text').textContent,node.getAttribute('transform')]
    })""")
   before=signature()
   assert all(x[0]=='Assigned' for x in before),before
   choices=p.locator('#styles button').evaluate_all('nodes=>nodes.map(el=>el.id)')
   assert len(set(choices))==17 and 'fresco' in choices
   for style in choices:
    p.click('#'+style)
    assert p.get_attribute('#'+style,'aria-pressed')=='true'
    assert before==signature()
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    row['exports'][style]=[download(p,'#saveSite'),download(p,'#saveUnit')]
    if name=='chromium' and style in ['ink','fresco','storybook','night','watercolor','blueprint']:
      violations=p.evaluate("""async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return r.violations.map(v=>[v.id,v.nodes[0].target,v.nodes[0].failureSummary])}""")
      assert not violations,violations
      row['audit'].append({'style':style,'violations':violations})
   assert len(set(sum(row['exports'].values(),[])))==2*len(choices)
   for key,views in [('exterior',['elevation','section','exploded','site']),('interior',['floor','section','cutaway','isometric'])]:
    for view in views:
     p.select_option('#'+key,view)
     assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
   assert signature()==before
   p.uncheck('#show')
   assert not p.locator('[data-attachments]').count()
   p.check('#show')
   assert before==signature()
   p.click('#watercolor')
   p.click('#mix summary')
   p.select_option('#texture','pencil')
   with p.expect_download() as save:p.click('#saveStyle')
   raw=Path(save.value.path()).read_bytes()
   custom=json.loads(raw)
   assert custom['materials']['wall']=='pencil'
   original=download(p,'#saveSite')
   assert original!=row['exports']['watercolor'][0]
   p.click('#resetStyle')
   assert download(p,'#saveSite')==row['exports']['watercolor'][0]
   p.set_input_files('#styleFile',{'name':'custom.json','mimeType':'application/json','buffer':raw})
   p.wait_for_function("document.querySelector('#caption').textContent.includes('Custom style')")
   assert before==signature() and download(p,'#saveSite')==original
   p.set_input_files('#styleFile',{'name':'bad.json','mimeType':'application/json','buffer':b'{}'})
   p.wait_for_function("document.querySelector('#issue').textContent.length>0")
   assert download(p,'#saveSite')==original
   assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
   row['custom']=original
   assert not errors,errors
   rows.append(row)
   print(name,width,'passed',flush=True)
   p.close()
  b.close()
assert len({x['custom'] for x in rows})==1
assert all(x['exports']==rows[0]['exports'] for x in rows),rows
(out/'styles.json').write_text(json.dumps(rows,indent=2))
