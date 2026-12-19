"""Check the offline guide on narrow and desktop screens."""
import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]/'dist'
repository='https://github.com/pruefwerk/bellotto'
def check_repository(page):
 link=page.get_by_role('link',name='Bellotto on GitHub')
 assert link.get_attribute('href')==repository
 assert link.locator('svg').is_visible()
 assert link.bounding_box()['x']+link.bounding_box()['width']<=page.viewport_size['width']

results=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'])
 for width in [1380,360]:
  p=b.new_page(viewport=dict(width=width,height=920))
  errors=[]
  p.on("pageerror",lambda e: errors.append(str(e)))
  p.goto((root/'index.html').as_uri())
  check_repository(p)
  if width==1380:p.screenshot(path=root/'reports'/'guide.png')
  assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
  assert p.locator('button[data-plate]').count()==4
  for button in p.locator('button[data-plate]').all():
   button.click()
   assert p.locator('.plate:visible svg').count()==1
   assert p.locator('#'+button.get_attribute('data-plate')).is_visible()
  total=p.locator('#entries details').count()
  assert total>300
  p.fill('#query','createScene')
  assert 0<p.locator('#entries details:visible').count()<total
  p.locator('#entries details:visible summary').first.click()
  assert p.locator('#entries pre:visible').count()==1
  assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
  p.locator('#terms summary').click()
  assert p.locator('#terms pre').text_content()==(root/'LICENSE').read_text()
  assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
  for a in p.locator('a').all():
   href=a.get_attribute('href')
   if href==repository:continue
   if href.startswith('#'):assert p.locator(href).count()==1,href
   else:assert (root/href).is_file(),href
  p.add_script_tag(path=os.environ['AXE_PATH'])
  v=p.evaluate('async()=> (await axe.run()).violations.map(v=>[v.id,v.nodes[0].target])')
  print(width,v,errors)
  assert not v and not errors
  results.append(dict(width=width,entries=total,violations=v,errors=errors))
  p.goto((root/'api'/'index.html').as_uri())
  check_repository(p)
  p.close()
 b.close()
(root/'reports'/'guide.json').write_text(json.dumps(results,indent=2))
