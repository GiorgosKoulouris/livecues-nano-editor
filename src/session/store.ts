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
   * With its Unsaved Changes flag. `null` until read, and after a Preset change on the
   * pedal until its dump; after the user's own, the old one stays until then.
   */
  loadedPreset: LoadedPreset | null;
  cabSettings: CabSettings | null;
  captureSlots: readonly string[] | null;
  cabSlots: readonly CabName[] | null;
  library: Library | null;
  footswitches: Footswitches | null;
  /** The latest thing to tell the user briefly; `id` tells one from the next. */
  notice: { kind: 'unsavedDiscarded'; id: number } | null;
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
