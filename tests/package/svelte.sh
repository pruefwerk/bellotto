#!/usr/bin/env bash
# The app is separate from the library and its runtime import graph.
set -euo pipefail
script="$PWD/tests/browser"
packs="${1:-..}"
target=$(mktemp -d)
trap 'rm -rf "$target"' EXIT
cp -R examples/sveltekit/. "$target/"
cp "$packs"/pruefwerk-bellotto-*.tgz "$target/bellotto.tgz"
cd "$target"
npm install --ignore-scripts --no-audit --no-fund
npm run build
node --input-type=module <<'JS'
import {Server} from './.svelte-kit/output/server/index.js'
import {manifest} from './.svelte-kit/output/server/manifest.js'
import assert from 'node:assert/strict'
const server=new Server(manifest)
await server.init({env:{}})
const response=await server.respond(new Request('http://localhost/'),{getClientAddress:()=> '127.0.0.1'})
assert.equal(response.status,200)
assert.match(await response.text(),/Oak House/)
console.log('SvelteKit server rendered Oak House')
JS
python3 "$script/hydrate.py"
