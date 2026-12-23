/**
 * The opt-in gate for Experimental Actions: which actions are still experimental, and
 * the switch that makes them available.
 */
import { useSyncExternalStore } from 'react';

export type GatedAction =
  | 'copy'
  | 'move'
  | 'swap'
  | 'delete'
  | 'footswitchAssignment'
  | 'presetFileImport'
  | 'snapshotRestore';

/**
 * Empty now: every write is verified on a pedal (docs/verification/). Add an action
 * whose write is not yet, and remove it once it is. While this is empty, the switch and
 * all that is said of Experimental Actions are left out.
 */
export const experimental: ReadonlySet<GatedAction> = new Set<GatedAction>();

const STORAGE_KEY = 'nanoeditor.experimentalActions';

/** Nothing stored means the risk was never confirmed in this browser. */
type Choice = 'on' | 'off' | null;

/** The choice that storage would not take, kept for this visit only. */
let unstored: Choice = null;
const listeners = new Set<() => void>();

function read(): Choice {
  if (unstored) return unstored;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'on' || stored === 'off' ? stored : null;
  } catch {
    return null;
  }
}

function write(choice: 'on' | 'off') {
  try {
    localStorage.setItem(STORAGE_KEY, choice);
    unstored = null;
  } catch {
    unstored = choice;
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab may flip the switch.
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function useExperimentalChoice() {
  const choice = useSyncExternalStore(subscribe, read);
  return {
    on: choice === 'on',
    /** The risk was confirmed before, so turning on asks nothing. */
    confirmed: choice !== null,
    set: (on: boolean) => write(on ? 'on' : 'off'),
  };
}

/**
 * How the UI offers `action`: leave it out unless `available`, and give its keys the
 * `EXP` legend when `exp`.
 */
export function useExperimental(action: GatedAction): { available: boolean; exp: boolean } {
  const { on } = useExperimentalChoice();
  const exp = experimental.has(action);
  return { available: !exp || on, exp };
}
