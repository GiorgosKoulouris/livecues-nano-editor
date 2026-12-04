# LiveCues NanoEditor

[![Coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FGiorgosKoulouris%2Flivecues-nano-editor%2Fbadges%2Fcoverage.json)](https://github.com/GiorgosKoulouris/livecues-nano-editor/actions/workflows/check.yml)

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

## CI and coverage

The Check workflow runs on pull requests and on pushes to `stage` and `main`; pushes to `dev` run nothing. CodeQL and dependency review run beside it, and Dependabot opens weekly update pull requests against `dev`.

`npm run test` fails when coverage drops below the thresholds in `vite.config.ts`; the report is in `coverage/index.html`. A push to `main` writes line coverage to the `badges` branch, which the badge above reads.

## Offline and icons

A build writes a service worker (`config/pwa.ts`, `config/serviceWorker.js`) that precaches every file; the dev server has none. After changing `public/icons/favicon.svg`, redraw the PNG icons with `node scripts/make-icons.mjs`.

## Deploy

Pushing a `v*` tag builds the site and deploys it to GitHub Pages, with the tag as the version in the footer. Branch pushes deploy nothing.

Set up the repository once, under Settings:

- General: make `main` the default branch.
- Code security: turn on Dependabot alerts, secret scanning, push protection and private vulnerability reporting.
- Pages: set the source to "GitHub Actions".
- Environments, `github-pages`: allow deployments from tags matching `v*`.
- Optional: an Actions variable `BASE_PATH`, to publish under another path than `/livecues-nano-editor/`.

## Credits

See [third-party notices](public/THIRD_PARTY_NOTICES.md).
