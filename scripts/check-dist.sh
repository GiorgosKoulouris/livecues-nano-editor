#!/bin/sh
# Fails if the production build holds a trace of the fake Web Bluetooth (spec §13).
set -e
cd "$(dirname "$0")/.."
marker=nanoEditorFakeBluetooth
source=e2e/support/fakeBluetooth.ts

# A renamed global would make the search below pass whatever the build holds.
if ! grep -q "$marker" "$source"; then
  echo "check-dist: $source no longer names $marker" >&2
  exit 1
fi
if [ ! -f dist/editor/index.html ]; then
  echo 'check-dist: no build in dist/' >&2
  exit 1
fi
# grep exits 1 when it finds nothing, and 2 when it cannot search.
status=0
grep -rl "$marker" dist >&2 || status=$?
if [ "$status" -ne 1 ]; then
  echo "check-dist: the fake Web Bluetooth is in the build, or dist/ cannot be read" >&2
  exit 1
fi
