import { en } from './en.ts';

export type StringKey = keyof typeof en;

export function t(key: StringKey): string {
  return en[key];
}
