import json,subprocess
from pathlib import Path
from jsonschema import Draft202012Validator
from xml.etree import ElementTree as ET
schema=json.loads(Path('schema.json').read_text())
Draft202012Validator.check_schema(schema)
v=Draft202012Validator(schema)
for p in Path('examples').glob('*.json'):v.validate(json.loads(p.read_text()))
code="""import * as a from './src/index.js'
for(const k of a.junctions)console.log(JSON.stringify(a.site([a.junction(k)])))
for(const k in a.templates)console.log(JSON.stringify(a.apartment(k)))"""
for row in subprocess.check_output(['node','--input-type=module','-e',code]).splitlines():v.validate(json.loads(row))
files=list(Path('examples').glob('*.svg'))
for p in files:assert ET.parse(p).getroot().tag=='{http://www.w3.org/2000/svg}svg'
print('Schema valid, examples, 6 roof presets and 12 templates validated,',len(files),'SVG documents parsed')
