#!/bin/sh
# The full check: typecheck, lint, format, unit tests with coverage, then Playwright.
set -e
cd "$(dirname "$0")/.."
npm run check
npm run e2e
