# LiveCues NanoEditor

[![Coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FGiorgosKoulouris%2Flivecues-nano-editor%2Fbadges%2Fcoverage.json)](https://github.com/GiorgosKoulouris/livecues-nano-editor/actions/workflows/check.yml)
[![Release](https://img.shields.io/github/v/release/GiorgosKoulouris/livecues-nano-editor)](https://github.com/GiorgosKoulouris/livecues-nano-editor/releases/latest)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

An unofficial editor for the Neural DSP Nano Cortex. It runs in your browser and edits the pedal's sounds live over Bluetooth.

**[Open the editor](https://giorgoskoulouris.github.io/livecues-nano-editor/)**. No pedal? Choose **Try the Demo** there.

![The editor on the Demo Device: the Preset list, the Signal Chain and the Amp faceplate](docs/images/editor.png)

## What you can do

- See all 64 Presets and the whole Signal Chain at once.
- Edit the Gate, Capture, Amp, Cab/IR and FX Blocks as you play, with each stage laid out as a faceplate of knobs.
- Pick an FX Model from a grid arranged by Role, and audition Capture and Cab Slots in a dialog before you keep one.
- Save, rename, copy, move, swap and delete Presets, and choose which ones the footswitches load.
- Export a Preset to a Preset File, and import it again.
- Get a Snapshot of the stored Preset before a Save, kept in your browser, and restore it.
- Use the Tuner, Tempo and, on firmware 2.3 and later, the Metronome.
- Install it as an app and use it with no network.

## What you need

- Chrome or Edge on a desktop computer, with Bluetooth
- A Nano Cortex with firmware 2.2.1 or 2.3.x
- Cortex Cloud disconnected from the pedal

**Back up your Presets in Cortex Cloud first.**

## Privacy

Your data is not collected: no analytics, no cookies. Preset Files and Snapshots stay on your computer.

## Help and feedback

- [Help page](https://giorgoskoulouris.github.io/livecues-nano-editor/help/)
- [Report a bug or ask for a feature](https://github.com/GiorgosKoulouris/livecues-nano-editor/issues/new/choose)
- [Report a vulnerability](SECURITY.md)
- [Changelog](CHANGELOG.md)

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

### Run it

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

### CI and coverage

The Check workflow runs on pull requests and on pushes to `stage` and `main`; pushes to `dev` run nothing. CodeQL and dependency review run beside it, and Dependabot opens weekly update pull requests against `dev`.

`npm run test` fails when coverage drops below the thresholds in `vite.config.ts`; the report is in `coverage/index.html`. A push to `main` writes line coverage to the `badges` branch, which the badge above reads.

### Offline and icons

A build writes a service worker (`config/pwa.ts`, `config/serviceWorker.js`) that precaches every file; the dev server has none. After changing `public/icons/favicon.svg`, redraw the PNG icons with `node scripts/make-icons.mjs`.

### Deploy

Pushing a `v*` tag builds the site and deploys it to GitHub Pages, with the tag as the version in the footer, then creates the GitHub release from that version's `CHANGELOG.md` section (the README badge reads it). Branch pushes deploy nothing.

Set up the repository once, under Settings:

- General: make `main` the default branch.
- Code security: turn on Dependabot alerts, secret scanning, push protection and private vulnerability reporting.
- Pages: set the source to "GitHub Actions".
- Environments, `github-pages`: allow deployments from tags matching `v*`.
- Optional: an Actions variable `BASE_PATH`, to publish under another path than `/livecues-nano-editor/`.

## Credits

The Bluetooth protocol comes from community work by [choldy](https://github.com/choldy/nano-cortex-web-editor), [DrD85](https://github.com/DrD85/nano-cortex-editor) and [AJs-Creations](https://github.com/AJs-Creations/nano-cortex-editor). See the [third-party notices](public/THIRD_PARTY_NOTICES.md).

Unofficial. Not affiliated with or endorsed by Neural DSP.
