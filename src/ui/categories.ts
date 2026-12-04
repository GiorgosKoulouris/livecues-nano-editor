import type { StringKey } from '../strings';

export const CATEGORIES = [
  'overdrive',
  'utility',
  'wah',
  'compressor',
  'pitch',
  'eq',
  'modulation',
  'delayReverb',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_NAMES: Record<Category, StringKey> = {
  overdrive: 'category.overdrive',
  utility: 'category.utility',
  wah: 'category.wah',
  compressor: 'category.compressor',
  pitch: 'category.pitch',
  eq: 'category.eq',
  modulation: 'category.modulation',
  delayReverb: 'category.delayReverb',
};
