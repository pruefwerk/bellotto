#!/usr/bin/env bash
set -euo pipefail
export AXE_PATH="${AXE_PATH:-$PWD/node_modules/axe-core/axe.min.js}"
if [ -z "${CHROMIUM_PATH:-}" ]; then
  CHROMIUM_PATH=$(python3 - <<'PY'
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 print(pw.chromium.executable_path)
PY
)
  export CHROMIUM_PATH
fi
for test in guide browser workbench live styles; do
  python3 "tests/browser/$test.py"
done
bash tests/package/svelte.sh dist/pkg
bash tests/package/frameworks.sh dist/pkg
