/**
 * Writes the Tempo and, from 2.3, the Metronome.
 *
 * From 2.3: the first frame after a close only opens the pedal's tempo screen, so a
 * change is open, its answer, the writes, a close once it has settled and a state
 * read. Every frame is whole, or the Metronome is reset. Before 2.3: live writes,
 * which are only heard, then one that puts the value into the Preset.
 *
 * Sequences and timings from the AJs Creations protocol notes §11 and editor (MIT,
 * AJs Creations).
 */
import {
  setTempo,
  tempoRange,
  tempoScreen,
  tempoScreenClose,
  uses23Encodings,
  type Metronome,
} from '../codec/index.ts';
import { loadMetronome, storeMetronome } from './metronome.ts';

export const TEMPO_TIMING = {
  /** The least time between writes while a value moves. */
  gap: 120,
  /** How long the answer to the open is waited for. */
  openWait: 300,
  /** How long a change is left to settle, by what made it. */
  step: 800,
  tap: 2600,
  metronome: 1500,
} as const;

/** `step`: the value moves; `release`: a drag ended; `enter`: it was typed. */
export type TempoHow = 'step' | 'release' | 'tap' | 'enter';

export type TempoAction =
  | { type: 'setTempo'; bpm: number; how: TempoHow }
  | { type: 'setTempoMode'; global: boolean }
  /** From 2.3. */
  | { type: 'setMetronome'; change: Partial<Metronome> }
  /** The editor's Tempo panel closed. */
  | { type: 'endTempo' };

// Keyed by the type, so that a new action cannot be left out.
const TEMPO_ACTIONS: Record<TempoAction['type'], true> = {
  setTempo: true,
  setTempoMode: true,
  setMetronome: true,
  endTempo: true,
};

export const isTempoAction = <A extends { type: string }>(
  action: A | TempoAction,
): action is TempoAction => Object.hasOwn(TEMPO_ACTIONS, action.type);

export type TempoValue = { bpm: number; global: boolean };

/** What the pedal has reported, read afresh at each use. */
export type TempoPedal = {
  firmware: string | null;
  /** The Loaded Preset's; `null` while there is none to write to. */
  tempo: TempoValue | null;
  externalClock: boolean;
};

export type TempoHost = {
  pedal: () => TempoPedal;
  /** `live`: of no use once the pedal changes the Preset. A key lets a later write replace it. */
  write: (frame: Uint8Array, options?: { key?: string; live?: boolean }) => void;
  /** The Loaded Preset's Tempo was written: it has not reported on that yet. */
  edited: () => void;
  readBack: () => void;
  /** What `shown`, `unsent` or `metronome` give has changed. */
  changed: () => void;
};

/** From 2.3, how long until the screen closes. A typed value goes at once. */
const SETTLE: Record<TempoHow, number> = {
  step: TEMPO_TIMING.step,
  release: TEMPO_TIMING.step,
  tap: TEMPO_TIMING.tap,
  enter: 0,
};

export class TempoControl {
  metronome = loadMetronome();
  /** What the editor has set and no state dump has shown yet. */
  shown: TempoValue | null = null;
  /** Counts the writes, so that an older state dump is told apart. */
  writes = 0;

  private screen: 'closed' | 'opening' | 'open' = 'closed';
  /** From 2.3: the screen was opened by the editor, which closes it again. */
  private ours = false;
  /** From 2.3: a frame still to be written. */
  private waiting = false;
  /** The Preset's Tempo has been changed but not yet written into it. */
  private moved = false;
  /** Before 2.3: the last live write whose value is not in the Preset yet. */
  private live: TempoValue | null = null;
  private written: TempoValue | null = null;
  private lastWrite = -Infinity;
  private closeWhenOpen = false;
  private openTimer: ReturnType<typeof setTimeout> | undefined;
  private gapTimer: ReturnType<typeof setTimeout> | undefined;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  private flushed: (() => void)[] = [];

  private readonly host: TempoHost;

  constructor(host: TempoHost) {
    this.host = host;
  }

  /** A change to the Preset's Tempo that is still on its way. */
  get unsent(): boolean {
    return this.moved && this.shown?.global === false;
  }

  private get busy(): boolean {
    return (
      this.waiting ||
      this.live !== null ||
      this.screen === 'opening' ||
      this.settleTimer !== undefined
    );
  }

  perform(action: TempoAction): boolean {
    if (action.type === 'endTempo') {
      void this.flush();
      return true;
    }
    const { firmware, tempo, externalClock } = this.host.pedal();
    // Nothing is written while an external MIDI clock sets the tempo.
    if (firmware === null || !tempo || externalClock) return false;
    const from23 = uses23Encodings(firmware);
    const now = this.shown ?? tempo;
    const { min, max } = tempoRange(firmware);
    switch (action.type) {
      case 'setTempo': {
        const bpm = Math.min(max, Math.max(min, action.bpm));
        const next = { ...now, bpm };
        const changed = bpm !== now.bpm;
        if (!from23) this.live22(next, changed, action.how);
        // A release or Enter after the value was written only ends the change.
        else if (changed || action.how === 'tap') this.change23(next, SETTLE[action.how]);
        else if (this.busy) this.settleIn(SETTLE[action.how]);
        break;
      }
      case 'setTempoMode': {
        if (action.global === now.global) return true;
        const next = { ...now, global: action.global };
        if (!from23) this.live22(next, true, 'enter');
        else this.change23(next, 0);
        break;
      }
      case 'setMetronome':
        if (!from23) return false;
        this.metronome = { ...this.metronome, ...action.change };
        storeMetronome(this.metronome);
        this.change23(now, TEMPO_TIMING.metronome);
        break;
    }
    this.host.changed();
    return true;
  }

  /** Writes what is pending and ends the change. `null` when that is done already. */
  flush(): Promise<void> | null {
    if (this.live) {
      this.commit22();
      this.host.changed();
      return null;
    }
    if (!this.ours) return null;
    const closed = new Promise<void>((resolve) => this.flushed.push(resolve));
    this.settleIn(0);
    return closed;
  }

  /** The pedal answered a write. */
  answered(): void {
    if (this.screen === 'opening') this.opened();
  }

  /** A state dump asked for after `writes` writes. */
  dumped(writes: number, screenOpen: boolean): void {
    // An external clock has taken over: nothing more of a change is to be written.
    if (this.host.pedal().externalClock && (this.busy || this.ours)) return this.abandon();
    if (writes !== this.writes || this.busy || this.ours) return;
    this.screen = screenOpen ? 'open' : 'closed';
    this.shown = this.written = null;
    this.moved = false;
  }

  /** Another Preset: what is pending is dropped, and no state read is asked for. */
  abandon(): void {
    const { ours } = this;
    this.reset();
    if (ours) this.host.write(tempoScreenClose());
  }

  /** The link is gone. */
  reset(): void {
    clearTimeout(this.openTimer);
    clearTimeout(this.gapTimer);
    clearTimeout(this.settleTimer);
    this.openTimer = this.gapTimer = this.settleTimer = undefined;
    this.screen = 'closed';
    this.ours = this.waiting = this.moved = this.closeWhenOpen = false;
    this.live = this.shown = this.written = null;
    this.lastWrite = -Infinity;
    this.release();
  }

  private release(): void {
    this.flushed.splice(0).forEach((done) => done());
  }

  // Before 2.3.

  private live22(next: TempoValue, changed: boolean, how: TempoHow): void {
    if (changed) {
      this.shown = this.live = next;
      this.moved = true;
      this.writes++;
      this.host.write(setTempo(next.bpm, true, next.global), { key: 'tempo', live: true });
    }
    if (!this.live) return;
    clearTimeout(this.settleTimer);
    this.settleTimer = undefined;
    if (how === 'release' || how === 'enter') this.commit22();
    else {
      this.settleTimer = setTimeout(() => {
        this.commit22();
        this.host.changed();
      }, SETTLE[how]);
    }
  }

  private commit22(): void {
    const value = this.live;
    clearTimeout(this.settleTimer);
    this.settleTimer = undefined;
    if (!value) return;
    this.live = null;
    this.moved = false;
    this.writes++;
    this.host.write(setTempo(value.bpm, false, value.global), { live: true });
    if (!value.global) this.host.edited();
    this.host.readBack();
  }

  // From 2.3.

  private change23(next: TempoValue, settleMs: number): void {
    const before = this.shown ?? this.host.pedal().tempo!;
    if (next.bpm !== before.bpm || next.global !== before.global) this.moved = true;
    // The open carries what the pedal has, not what is on its way.
    this.written ??= before;
    this.shown = next;
    this.waiting = true;
    if (this.screen === 'closed') this.open();
    else {
      this.ours = true;
      this.pump();
    }
    this.settleIn(settleMs);
  }

  private open(): void {
    this.screen = 'opening';
    this.ours = true;
    this.closeWhenOpen = false;
    this.writeWhole(this.written!);
    this.openTimer = setTimeout(() => this.opened(), TEMPO_TIMING.openWait);
  }

  private opened(): void {
    clearTimeout(this.openTimer);
    this.screen = 'open';
    if (this.closeWhenOpen) this.close();
    else this.pump();
  }

  private writeWhole({ bpm, global }: TempoValue): void {
    this.writes++;
    this.host.write(tempoScreen(bpm, global, this.metronome), { live: true });
  }

  /** Writes the latest value, no sooner than the gap allows. */
  private pump(): void {
    if (this.screen !== 'open' || !this.waiting || this.gapTimer !== undefined) return;
    const wait = this.lastWrite + TEMPO_TIMING.gap - Date.now();
    if (wait <= 0) return this.writeValue();
    this.gapTimer = setTimeout(() => {
      this.gapTimer = undefined;
      this.pump();
    }, wait);
  }

  private writeValue(): void {
    const value = this.shown!;
    this.waiting = false;
    this.lastWrite = Date.now();
    this.writeWhole(value);
    const changed = this.moved;
    this.written = value;
    this.moved = false;
    if (changed && !value.global) this.host.edited();
    this.host.changed();
  }

  private settleIn(ms: number): void {
    clearTimeout(this.settleTimer);
    this.settleTimer = undefined;
    const finish = () => {
      this.settleTimer = undefined;
      if (this.screen === 'opening') this.closeWhenOpen = true;
      else this.close();
    };
    if (ms === 0) finish();
    else this.settleTimer = setTimeout(finish, ms);
  }

  private close(): void {
    clearTimeout(this.settleTimer);
    clearTimeout(this.gapTimer);
    this.settleTimer = this.gapTimer = undefined;
    if (this.waiting) this.writeValue();
    this.screen = 'closed';
    this.ours = this.closeWhenOpen = false;
    // A dump asked for before this still has the screen open.
    this.writes++;
    this.host.write(tempoScreenClose());
    this.host.readBack();
    this.release();
    this.host.changed();
  }
}
