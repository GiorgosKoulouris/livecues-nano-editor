import { useSyncExternalStore } from 'react';
import { browserBluetooth } from '../../session/webBluetooth';

/**
 * What the landing page can offer this visitor. `narrow`: the screen is too narrow for the editor,
 * whatever the browser. `unsupported`: wide enough, without Web Bluetooth. `ready`: both.
 */
export type Situation = 'narrow' | 'unsupported' | 'ready';

/** The narrowest viewport at which the editor shows without clipping (spec §11). */
const EDITOR_MIN_WIDTH = 1196;

const wide = () => window.matchMedia(`(min-width: ${EDITOR_MIN_WIDTH}px)`);

function followWidth(onChange: () => void) {
  const query = wide();
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function situation(): Situation {
  if (!wide().matches) return 'narrow';
  return browserBluetooth() === undefined ? 'unsupported' : 'ready';
}

/** The visitor's situation, following the width of the window as it changes. */
export const useSituation = () => useSyncExternalStore(followWidth, situation);
