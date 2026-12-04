/**
 * The built site on a server of the test's own, which it can switch off or publish a new
 * version to.
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveBasePath } from '../../config/basePath.ts';

const DIST = fileURLToPath(new URL('../../dist', import.meta.url));

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

/** Another cache name is what a new release's sw.js differs by, at the least. */
function newRelease(worker: string): string {
  const name = "const VERSION = '";
  if (!worker.includes(name)) throw new Error('sw.js no longer names its VERSION this way');
  return worker.replace(name, `${name}next-`);
}

export async function serveSite() {
  const base = resolveBasePath(process.env.BASE_PATH, true);
  let release = false;

  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url!, 'http://localhost');
    const path = pathname.slice(base.length) + (pathname.endsWith('/') ? 'index.html' : '');
    void readFile(join(DIST, path)).then(
      (content) => {
        response.writeHead(200, {
          'content-type': TYPES[extname(path)] ?? 'text/plain',
          'cache-control': 'no-cache',
        });
        response.end(path === 'sw.js' && release ? newRelease(content.toString()) : content);
      },
      () => response.writeHead(404).end(),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));

  return {
    url: `http://localhost:${(server.address() as AddressInfo).port}${base}`,
    publish: () => void (release = true),
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
