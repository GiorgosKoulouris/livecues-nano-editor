# CLAUDE.md

## Asking the user

Ask the user every question through the `AskUserQuestion` tool: clarifying questions, confirmations, choices between options, and drafts awaiting approval. Put independent questions in one call. Keep plain reply text for statements and results; a question there has no structured answer.

## Checks and references

- Full check, before calling work done: `sh scripts/check.sh` (`npm run check` plus Playwright, about two minutes). While iterating use `npm run check`; run `check.sh` once, after the last edit, and never two at once.
- A new e2e screenshot has no baseline and fails its first run: create it with `npx playwright test --update-snapshots <spec>`, then run `check.sh`.
- A user-visible change gets a `CHANGELOG.md` entry under `[Unreleased]` in the same commit.
- Community protocol sources (spec §2): `sh scripts/fetch-references.sh` puts them in `.references/`. Read them there.

## Agent skills

### Issue tracker

Issues live as local markdown files under `.scratch/<feature>/`, which is gitignored: edit them on disk and leave them out of `git add`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), recorded on each issue file's `Status:` line. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one root `GLOSSARY.md` plus `docs/adr/`. See `docs/agents/domain.md`.

## Branch flow

Branches run dev → stage → main. All commits go on `dev`. `stage` and `main` change only through `/branch-flow promote` and `/branch-flow ship`.

- Groups: 10
- Changelog: keep-a-changelog
- Version: package.json
- Glossary: GLOSSARY.md
- Release-notes: scripts/changelog-section.sh
- Ship: push
