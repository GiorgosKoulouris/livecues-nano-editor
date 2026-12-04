# LiveCues NanoEditor

An unofficial editor for the Neural DSP Nano Cortex

## Run it

Needs Node 22.

```sh
npm install
npm run dev      # http://localhost:5173
npm run check    # typecheck, lint, format check, unit tests
npx playwright install chromium
npm run e2e      # Playwright smoke test against the production build
sh scripts/check.sh  # check and e2e together
```

`npm run build` writes the site to `dist/` under `/livecues-nano-editor/`. Set `BASE_PATH` to use another base path.

## Credits

See [third-party notices](public/THIRD_PARTY_NOTICES.md).
