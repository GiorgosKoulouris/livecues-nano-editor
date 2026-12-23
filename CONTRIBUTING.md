# Contributing

Thanks for helping. For anything larger than a small fix, open an issue first.

## Pull requests

- Branch from `dev` and open the pull request against `dev`. GitHub proposes `main`, so change the base.
- Run `npm run check` and `npm run e2e` before you open it. Screenshot baselines match only inside the devcontainer; elsewhere use `npm run e2e -- --ignore-snapshots`.
- Use the terms in [GLOSSARY.md](GLOSSARY.md) in code and on screen.
- Put every on-screen string in `src/strings/en.ts`.
- For a change users can notice, add a line under `[Unreleased]` in [CHANGELOG.md](CHANGELOG.md).
- Decisions that shape the design are recorded in [docs/adr/](docs/adr/).

Setup and commands are in the [README](README.md#development).

## Safety on the pedal

- A write not yet verified on the maintainer's pedal ships as an Experimental Action, off by default. [docs/verification/](docs/verification/README.md) says how one is verified; a report from your own pedal helps as supporting evidence.
- Never read the parameters of an FX Block that is off: doing so has crashed the pedal.

## Vulnerabilities

Do not open a public issue. See [SECURITY.md](SECURITY.md).
