#!/bin/sh
# The full check: typecheck, lint, format, unit tests with coverage, then Playwright.
set -e
cd "$(dirname "$0")/.."
npm run check
# Playwright's ports are fixed, so worktrees of this repo take turns.
flock "$(git rev-parse --git-common-dir)/e2e.lock" npm run e2e
