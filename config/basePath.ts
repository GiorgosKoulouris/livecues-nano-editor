const PRODUCTION_BASE = '/livecues-nano-editor/';

/**
 * The public base path of the site. `configured` is the `BASE_PATH` environment variable;
 * `production` is true for a build and for previewing one.
 */
export function resolveBasePath(configured: string | undefined, production: boolean): string {
  const path = configured || (production ? PRODUCTION_BASE : '/');
  const trimmed = path.replace(/^\/+|\/+$/g, '');
  return trimmed ? `/${trimmed}/` : '/';
}
