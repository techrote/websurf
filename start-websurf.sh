#!/bin/sh
set -eu
cd "$(dirname "$0")"
export HOST=127.0.0.1 PORT=4173
printf '%s\n' 'WebSurf — XENOSCAPE-RENAISSANCE-001 — Draft/HOLD' \
  'Open http://127.0.0.1:4173/evaluator.html in your desktop browser.' \
  'Keep this terminal open while playing. Press Ctrl+C to stop.'
if command -v node >/dev/null 2>&1; then
  exec node tools/serve.mjs
elif command -v python3 >/dev/null 2>&1; then
  exec python3 tools/serve.py
else
  printf '%s\n' 'Install Node.js 22+ or Python 3, then run this file again.' >&2
  exit 1
fi
