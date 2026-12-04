// Apart from Key.tsx so that the Playwright tests, which cannot load CSS modules, can import it.
export const KEY_VARIANTS = ['lit', 'normal', 'quiet', 'sunk', 'ghost', 'danger'] as const;
export type KeyVariant = (typeof KEY_VARIANTS)[number];
