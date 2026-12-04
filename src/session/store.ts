/** What the UI shows. Read it with `useSyncExternalStore(store.subscribe, store.getState)`. */
import type {
  CabName,
  CabSettings,
  FirmwareSupport,
  Footswitches,
  Library,
  LoadedPreset,
} from '../codec/index.ts';
import type { TransportErrorKind, TransportState } from './transport.ts';

/** The Loaded Preset's settings; its Unsaved Changes are `EditorState.unsavedChanges`. */
export type LivePreset = Omit<LoadedPreset, 'unsavedChanges'>;

export type EditorState = {
  connection: TransportState;
  /** Why the last connection failed or ended; `null` after the user's own disconnect. */
  error: TransportErrorKind | null;
  firmware: string | null;
  support: FirmwareSupport | null;
  /** The pedal's serial number, which tells pedals apart. */
  serial: string | null;
  presetNames: readonly string[] | null;
  /**
   * As the pedal reported it, with the user's edits laid over it until the pedal has
   * reported on them. `null` until read, and after a Preset change on the pedal until
   * its dump; after the user's own, the old one stays until then.
   */
  loadedPreset: LivePreset | null;
  cabSettings: CabSettings | null;
  /**
   * The Loaded Preset has Unsaved Changes, counting an edit the pedal has not reported
   * on yet. `false` while another Preset loads: they are already given up.
   */
  unsavedChanges: boolean;
  /** The Preset the user asked for, until a dump confirms what is loaded. */
  loadingPreset: number | null;
  captureSlots: readonly string[] | null;
  cabSlots: readonly CabName[] | null;
  library: Library | null;
  footswitches: Footswitches | null;
  /** The latest thing to tell the user briefly; `id` tells one from the next. */
  notice: { kind: 'unsavedDiscarded' | 'saveFailed' | 'loadFailed'; id: number } | null;
};

export const disconnectedState = (): EditorState => ({
  connection: 'disconnected',
  error: null,
  firmware: null,
  support: null,
  serial: null,
  presetNames: null,
  loadedPreset: null,
  cabSettings: null,
  unsavedChanges: false,
  loadingPreset: null,
  captureSlots: null,
  cabSlots: null,
  library: null,
  footswitches: null,
  notice: null,
});

export class Store {
  private state = disconnectedState();
  private readonly listeners = new Set<() => void>();

  readonly getState = (): EditorState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Listeners hear of it only when a value differs. */
  set(change: Partial<EditorState>): void {
    const keys = Object.keys(change) as (keyof EditorState)[];
    if (keys.every((key) => Object.is(this.state[key], change[key]))) return;
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}
