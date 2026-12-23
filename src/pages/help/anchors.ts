/** The help page's sections, in page order (spec §11). Their ids are linked to, so keep them.
 * `experimental` is on the page only while an action is experimental. */
export const HELP_ANCHORS = [
  'getting-started',
  'signal-chain',
  'knobs',
  'presets',
  'files-and-snapshots',
  'tuner-and-tempo',
  'experimental',
  'troubleshooting',
  'credits',
] as const;

export type HelpAnchor = (typeof HELP_ANCHORS)[number];
