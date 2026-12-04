import { en } from './en.ts';

export type StringKey = keyof typeof en;

/** `values` fill the `{name}` placeholders. */
export function t(key: StringKey, values: Record<string, string> = {}): string {
  return en[key].replace(/\{(\w+)\}/g, (all, name: string) => values[name] ?? all);
}
