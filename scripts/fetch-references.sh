#!/bin/sh
# Fetches the community protocol sources of spec §2, at pinned commits, into .references/.
# Only the MIT-licensed repos and the v1 feature reference are listed.
set -e
cd "$(dirname "$0")/.."

fetch() {
  dir=".references/$(echo "$1" | tr / _)"
  [ -d "$dir/.git" ] || git init -q "$dir"
  git -C "$dir" cat-file -e "$2^{commit}" 2>/dev/null ||
    git -C "$dir" fetch -q --depth 1 "https://github.com/$1.git" "$2"
  git -C "$dir" checkout -q --detach "$2"
  echo "$dir"
}

fetch AJs-Creations/nano-cortex-editor fbc18ea9c3099097c990e6c3b502d72dcab1656b
fetch AJs-Creations/nano-cortex-editor-mac 7081a0a64b91bc5c9112211ce39d0346110a72c6
fetch DrD85/nano-cortex-editor 6a9b5719226c38aaebd8671272c2baf9525871d5
fetch DrD85/nano-cortex-web-editor-with-Fx-Pictures e0bc56898148c910868a52ab234f685df080a563
fetch choldy/nano-cortex-web-editor 9b30ad286ecb37bbe0a3ce8a0626b8e8d1cc04b9
