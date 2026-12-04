/** The editor's query parameters for the Demo Device (spec §10). */
import type { DemoOptions } from './device.ts';

/**
 * `null` without `?demo`. `dev` is `import.meta.env.DEV`: only there does `fw=`
 * choose the firmware.
 */
export function demoOptions(search: string, dev: boolean): DemoOptions | null {
  const params = new URLSearchParams(search);
  if (!params.has('demo')) return null;
  const firmware = dev ? params.get('fw') : null;
  return firmware ? { firmware } : {};
}
