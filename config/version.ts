/**
 * The version the site shows. `tag` is the `APP_VERSION` environment variable, which the deploy
 * workflow sets to the pushed `v*` tag; other builds show the version from package.json.
 */
export function resolveVersion(tag: string | undefined, packageVersion: string): string {
  return tag ? tag.replace(/^v/, '') : packageVersion;
}
