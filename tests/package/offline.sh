#!/usr/bin/env bash
# Run from a source root with the Bellotto archive in the parent directory.
set -euo pipefail
here="$PWD"
packs=$(cd "${1:-..}" && pwd)
target=$(mktemp -d)
trap 'rm -rf "$target"' EXIT
compiler=$(command -v tsc)
cd "$target"
printf '%s\n' '{"name":"installed-consumer","type":"module","private":true}' >package.json
npm install --ignore-scripts --offline --no-audit --no-fund "$packs"/pruefwerk-bellotto-*.tgz
cmp "$here/LICENSE" node_modules/@pruefwerk/bellotto/LICENSE
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const root='node_modules/@pruefwerk/bellotto/'
const pkg=JSON.parse(readFileSync(root+'package.json'))
assert.equal(pkg.private,true)
assert.equal(pkg.license,'SEE LICENSE IN LICENSE')
assert.match(readFileSync(root+'LICENSE','utf8'),/^SPDX-License-Identifier: LicenseRef-Bellotto-IBSA-1\.1$/m)
console.log('Installed license matches the source and package metadata')
JS
cat >engine.ts <<'TS'
import {block,site,createSpatialIndex,unitScene,apartment,renderEnvelope} from '@pruefwerk/bellotto/engine'
import {defineStyle} from '@pruefwerk/bellotto/engine'
unitScene(apartment()).render({style:defineStyle({name:'test'})})
import {evaluateSolid,visibleFragments,regionGeometry,circleProfile} from '@pruefwerk/bellotto/engine'
const shape={profile:circleProfile([2,2],2),holes:[circleProfile([2,2],1)]}
if(Math.abs(regionGeometry(shape).netArea-3*Math.PI)>1e-8)throw Error('Missing native area')
const mass=evaluateSolid({kind:'extrude',region:shape,height:2})
if(!mass.report?.closed||!visibleFragments(mass.faces.map(p=>({p}))).fragments.length)throw Error('Missing hollow extrusion')
const house=block('west','L',{roof:'gabled'})
if(!createSpatialIndex(site([house])).locate([2,4,1.5]).length)throw Error('Missing host')
if(!renderEnvelope(house).svg.startsWith('<svg'))throw Error('Invalid exterior')
if(!unitScene(apartment('family')).render({view:'isometric'}).startsWith('<svg'))throw Error('Invalid apartment')
console.log('Installed engine subpath passed')
TS
"$compiler" --strict --module nodenext --target es2022 engine.ts
node engine.js
cp "$here"/tests/package/engine-check.mjs .
node engine-check.mjs
cp "$here"/tests/package/offline-consumer.mjs .
node offline-consumer.mjs
bin=node_modules/.bin/bellotto
test -x node_modules/.bin/pruefwerk-architecture
"$bin" validate node_modules/@pruefwerk/bellotto/examples/spatial.json
"$bin" objects node_modules/@pruefwerk/bellotto/examples/spatial.json --out=refs.json
"$bin" unit family --out=family.json
"$bin" dxf family.json --out=family.dxf
"$bin" import family.dxf --out=roundtrip.json
"$bin" validate roundtrip.json
sed -e "s|'../src/tour/tour.js'|'@pruefwerk/bellotto/tour'|g" -e "s|'../src/engine/geometry.js'|'@pruefwerk/bellotto/geometry'|g" -e "s|'../src/index.js'|'@pruefwerk/bellotto'|g" -e "s|'../src/integrations/element.js'|'@pruefwerk/bellotto/element'|g" -e "s|'../src/engine/engine.js'|'@pruefwerk/bellotto/engine'|g" "$here"/tests/types.ts >installed.ts
"$compiler" --strict --module nodenext --target es2022 --noEmit installed.ts
echo 'TypeScript installed consumer passed'
