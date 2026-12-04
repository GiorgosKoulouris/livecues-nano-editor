import type { StringKey } from '../../strings';

export type NamedLink = { name: StringKey; href: string };

export const CREDITS: NamedLink[] = [
  { name: 'landing.credit.choldy', href: 'https://github.com/choldy/nano-cortex-web-editor' },
  { name: 'landing.credit.drd85', href: 'https://github.com/DrD85/nano-cortex-editor' },
  { name: 'landing.credit.ajs', href: 'https://github.com/AJs-Creations/nano-cortex-editor' },
];

export const OTHER_APPS: NamedLink[] = [
  {
    name: 'landing.app.videoCues',
    href: 'https://github.com/GiorgosKoulouris/livecues-videocues',
  },
  {
    name: 'landing.app.reaperRemote',
    href: 'https://github.com/GiorgosKoulouris/livecues-reaper-remote',
  },
  {
    name: 'landing.app.lightCues',
    href: 'https://github.com/GiorgosKoulouris/livecues-lightcues',
  },
];
