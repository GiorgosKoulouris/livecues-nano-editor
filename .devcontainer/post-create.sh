#!/bin/bash
set -e

git config --global --add safe.directory /workspace

# Named volumes can start out root-owned; make sure node owns them.
sudo chown node:node /workspace/node_modules /home/node/.cache/ms-playwright /home/node/.claude

# Once the project exists (issue 01), install dependencies and the matching Playwright Chromium.
if [ -f package.json ]; then
    if [ -f package-lock.json ]; then npm ci; else npm install; fi
    npx playwright install chromium
fi
