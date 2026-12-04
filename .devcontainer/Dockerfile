FROM mcr.microsoft.com/devcontainers/typescript-node:22-bookworm

# System libraries (and fonts) that Playwright's Chromium needs. The browser binary itself is
# installed by post-create.sh, so it always matches the project's @playwright/test version.
RUN npx -y playwright@1 install-deps chromium \
    && rm -rf /var/lib/apt/lists/*

# Create these as node, so the named volumes mounted on them start out owned by node.
RUN mkdir -p /home/node/.claude /home/node/.npm /home/node/.cache/ms-playwright /workspace/node_modules \
    && chown -R node:node /home/node/.claude /home/node/.npm /home/node/.cache /workspace

USER node
