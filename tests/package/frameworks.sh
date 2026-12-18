#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
base=$PWD
cp -R examples/frameworks/. "$tmp/"
cp "$1"/pruefwerk-bellotto-*.tgz "$tmp/bellotto.tgz"
cd "$tmp"
npm install --ignore-scripts --no-audit --no-fund
npm run build
python3 "$base/tests/browser/frameworks.py"
