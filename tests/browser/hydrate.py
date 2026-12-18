"""Run from the built, isolated consumer directory."""
from playwright.sync_api import sync_playwright
import subprocess as sp,socket,os,time
with socket.socket() as sock:
 sock.bind(('127.0.0.1',0))
 port=sock.getsockname()[1]
server=sp.Popen(['node','node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',str(port),'--strictPort'])
try:
 for i in range(60):
  try:
   with socket.create_connection(('127.0.0.1',port),timeout=.2):break
  except OSError:time.sleep(.12)
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
  p=b.new_page()
  errors=[]
  p.on('pageerror',lambda e: errors.append(str(e)))
  p.set_default_timeout(7000)
  p.goto('http://127.0.0.1:'+str(port))
  p.wait_for_selector('svg [data-element*="/floor/f0"]')
  p.select_option('select','f1')
  p.wait_for_selector('svg [data-element*="/floor/f1"]')
  assert not errors,errors
  print('SvelteKit hydrated and switched floors')
  b.close()
finally:
 server.terminate()
 server.wait()
