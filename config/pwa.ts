import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin } from 'vite';

const WORKER = new URL('serviceWorker.js', import.meta.url);

/** The paths of the files in `dir`, relative to it, as in a URL. */
const filesIn = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'));

/**
 * Writes sw.js, which precaches every file of the build, public/ included (spec §2). Its URLs are
 * relative to itself, so they follow the base path.
 */
export function serviceWorker(): Plugin {
  let publicDir = '';
  return {
    name: 'nanoeditor-service-worker',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle: {
      // After Vite has added the pages to the bundle.
      order: 'post',
      handler(_options, bundle) {
        const worker = readFileSync(WORKER, 'utf8');
        const files = [
          ...Object.values(bundle).map((output): [string, string | Uint8Array] => [
            output.fileName,
            output.type === 'chunk' ? output.code : output.source,
          ]),
          ...filesIn(publicDir).map((file): [string, Uint8Array] => [
            file,
            readFileSync(join(publicDir, file)),
          ]),
        ].sort(([a], [b]) => (a < b ? -1 : 1));
        // Any change to any file makes another sw.js, which is how a browser sees a new release.
        const hash = createHash('sha256').update(worker);
        for (const [name, content] of files) hash.update(name).update(content);
        const version = hash.digest('hex').slice(0, 16);
        const names = files.map(([name]) => name);
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `const VERSION = '${version}';\nconst FILES = ${JSON.stringify(names)};\n${worker}`,
        });
      },
    },
  };
}
