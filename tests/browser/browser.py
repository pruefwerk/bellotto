"""Open all eleven offline apps and check Bellotto branding and SVG output."""
from pathlib import Path
import json,os
from playwright.sync_api import sync_playwright
here=Path(__file__).resolve().parents[2]/'dist'/'reports'
root=here.parent
results=[]
names=['gallery','workbench','styles','live-devices','studio','live','site','geometry-lab','site-geometry-lab','spatial-studio','roof-studio']
with sync_playwright() as pw:
 for name in ['chromium','firefox','webkit']:
  b=getattr(pw,name).launch(**({'executable_path':os.environ['CHROMIUM_PATH'],'args':['--no-sandbox']} if name=='chromium' else {}))
  for app in names:
   errors=[]
   p=b.new_page(viewport={'width':1360,'height':940})
   p.on('pageerror',lambda e: errors.append(str(e)))
   p.goto((root/(app+'.html')).as_uri())
   p.wait_for_selector('#scene canvas' if app=='site-geometry-lab' else 'svg [points],svg [data-element],svg rect,svg polygon',state='attached',timeout=30000)
   title=p.title()
   print(name,app,title,errors,flush=True)
   assert 'Bellotto' in title and 'bellotto' in p.locator('body').inner_text().lower() and not errors
   if app=='styles':
    assert p.locator('#styles button').count()==16
    p.click('#ink')
    assert p.get_attribute('#ink','aria-pressed')=='true'
    assert p.locator('#unit svg').count() and p.locator('#house svg').count()
   results.append([name,app,title])
   p.close()
  b.close()
(here/'browser.json').write_text(json.dumps(results,indent=2,ensure_ascii=False))
