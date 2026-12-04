# Fresh rewrite; Bluetooth protocol ported from DrD85 nano-cortex-editor v1.19 and the AJs-Creations notes

The two repos this project began from (choldy/nano-cortex-web-editor and its fork DrD85/nano-cortex-web-editor-with-Fx-Pictures) are single 3–4k-line HTML files. We rewrite from scratch in React, TypeScript and Vite rather than fork them, because the site also needs landing and help pages, a PWA, a Demo Device and tests. The protocol layer is ported from DrD85/nano-cortex-editor v1.19 and the AJs-Creations protocol notes. Those are more complete and more recently verified, covering save to another slot, Move, Delete and the firmware 2.3 differences. Both are MIT, and their authors are credited. Apache-2.0 and GPL projects (such as rixrix/deskop-nano-cortex) are used only as reading material, never as copied code, so that the licence stays plain MIT.

## Considered Options

- **Refactor the V3.0 file step by step**: rejected because it would inherit that file's structure and quirks.
- **Host the V3.0 file with a wrapper**: rejected because it gives too little control for a public, maintained product.
