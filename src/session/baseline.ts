/**
 * The Stored Settings of the Loaded Preset (spec §8, Snapshots), from the load of a
 * Preset until the next one. They start from a dump without Unsaved Changes; the cab
 * settings and the FX Block values have their own reads, and are filled in as those
 * answer. The session makes the reads and says here what came of them.
 *
 * This is also where it is said which values need a read of their own.
 */
import {
  FX_BLOCKS,
  fxModelById,
  type CabName,
  type CabSettings,
  type FxBlock,
} from '../codec/index.ts';
import type { Action } from './actions.ts';
import { settingsOf, type PresetSettings, type SettingsSource } from './settingsOf.ts';
import type { LivePreset } from './store.ts';

/** Whether a Model has values to read, once its FX Block is on. */
export const hasParams = (model: number): boolean => !!fxModelById(model)?.params.length;

/** Whether an FX Block is on and has values, which only its own read brings. */
function needsValues(preset: LivePreset, block: FxBlock): boolean {
  const { enabled, model } = preset.fxBlocks[block];
  return enabled && hasParams(model);
}

/** Whether the values an FX Block needs are not there. */
export const lacksValues = (preset: LivePreset, block: FxBlock): boolean =>
  needsValues(preset, block) && preset.fxBlocks[block].values === null;

/** Whether the cab settings are needed and not there. */
export const lacksCabSettings = (preset: LivePreset, cabSettings: CabSettings | null): boolean =>
  preset.cabIr.slot !== null && !cabSettings;

const CAB_EDITS: ReadonlySet<Action['type']> = new Set<Action['type']>([
  'selectCabSlot',
  'setCabLevel',
  'setCabHighPass',
  'setCabLowPass',
  'setCabMic',
  'loadCabSlot',
]);

/** A part of the Stored Settings that has a read of its own. */
export type StoredPart = FxBlock | 'cab';

export type StoredStatus =
  /** A Preset was loaded, and the dump that shows what its slot holds is to come. */
  | { kind: 'awaiting' }
  /** That dump had Unsaved Changes, or has not come: nothing is known. */
  | { kind: 'unknown' }
  /** A read that is on its way or still to be made can add to what is held. */
  | { kind: 'filling'; missing: StoredPart[] }
  | { kind: 'complete' }
  | { kind: 'givenUp'; missing: StoredPart[] };

/** What one slot holds, as far as it was read. */
class Held {
  private readonly source: SettingsSource;
  private readonly values = new Map<FxBlock, readonly number[]>();
  /** The parts no read may fill any more: edited before they were, or given up. */
  private readonly closed = new Set<StoredPart>();

  /** FX Blocks that are off keep their Model and off state only. */
  constructor(source: SettingsSource) {
    this.source = {
      ...source,
      captureSlots: source.captureSlots && [...source.captureSlots],
      cabSlots: source.cabSlots && ([...source.cabSlots] as CabName[]),
    };
    for (const block of FX_BLOCKS) {
      const { enabled, values } = source.preset.fxBlocks[block];
      if (enabled && values) this.values.set(block, values);
    }
  }

  get index(): number {
    return this.source.preset.index;
  }

  /** The parts not read, whether or not a read can still bring them. */
  get missing(): StoredPart[] {
    const { preset, cabSettings } = this.source;
    const blocks: StoredPart[] = FX_BLOCKS.filter(
      (block) => needsValues(preset, block) && !this.values.has(block),
    );
    return lacksCabSettings(preset, cabSettings) ? ['cab', ...blocks] : blocks;
  }

  /** The missing parts that a read would still fill in. */
  get fillable(): StoredPart[] {
    return this.missing.filter((part) => !this.closed.has(part));
  }

  /** Hears of what the editor writes. */
  edited(action: Action): void {
    if (action.type === 'setFxModel' || action.type === 'setFxParam') {
      this.closed.add(action.block);
    }
    if (CAB_EDITS.has(action.type)) this.closed.add('cab');
  }

  /** `part` could not be read: what a later read finds may not be what is stored. */
  giveUp(part: StoredPart): void {
    this.closed.add(part);
  }

  readFx(block: FxBlock, now: LivePreset): void {
    const stored = this.source.preset.fxBlocks[block];
    const { model, values } = now.fxBlocks[block];
    if (!stored.enabled || stored.model !== model || !values) return;
    if (!this.values.has(block) && !this.closed.has(block)) this.values.set(block, values);
  }

  readCab(settings: CabSettings, now: LivePreset): void {
    if (this.source.cabSettings || this.closed.has('cab')) return;
    if (now.cabIr.slot === this.source.preset.cabIr.slot) this.source.cabSettings = settings;
  }

  settings(): PresetSettings {
    return settingsOf(this.source, this.values);
  }
}

export class StoredSettings {
  private held: Held | null = null;
  private awaiting = true;
  /** What the slot holds once the Save under way is confirmed. */
  private saved: Held | null = null;
  /** The parts not read since the Preset was loaded: what is shown may be from before. */
  private readonly unread = new Set<StoredPart>();
  private readonly waiters = new Set<() => void>();
  private readonly coming: (part: StoredPart | 'dump') => boolean;

  /** `coming`: whether a read of `part` is on its way or still to be made. */
  constructor(coming: (part: StoredPart | 'dump') => boolean) {
    this.coming = coming;
  }

  get status(): StoredStatus {
    if (this.awaiting) return { kind: this.coming('dump') ? 'awaiting' : 'unknown' };
    if (!this.held) return { kind: 'unknown' };
    const { missing, fillable } = this.held;
    if (missing.length === 0) return { kind: 'complete' };
    const filling = fillable.some((part) => this.coming(part));
    return { kind: filling ? 'filling' : 'givenUp', missing };
  }

  /** Whether more may still come. */
  get reading(): boolean {
    const { kind } = this.status;
    return kind === 'awaiting' || kind === 'filling';
  }

  /** The parts that have not been read. */
  get missing(): StoredPart[] {
    return this.held?.missing ?? [];
  }

  /** The slot they are of; `null` while nothing is held. */
  get index(): number | null {
    return this.held?.index ?? null;
  }

  /** As far as they were read; `null` unless they are known and of slot `index`. */
  settings(index: number): PresetSettings | null {
    return this.held?.index === index ? this.held.settings() : null;
  }

  /**
   * Resolves once nothing more is to come, or the Preset is replaced. There is no time
   * limit: every read ends, as answered or given up.
   */
  settled(): Promise<void> {
    if (!this.reading) return Promise.resolve();
    return new Promise((resolve) => this.waiters.add(resolve));
  }

  /** What is coming may have changed. Looked at once the caller's turn is over. */
  changed(): void {
    if (this.waiters.size === 0) return;
    queueMicrotask(() => {
      if (!this.reading) this.release();
    });
  }

  /** Another Preset, or the same one again: drops what was held. */
  reset(): void {
    this.held = this.saved = null;
    this.awaiting = true;
    this.unread.clear();
    this.release();
  }

  /**
   * Hears of a dump that is up to date; the first since the load shows what the slot
   * holds, unless it has `unsaved` changes. Returns the parts to read for it.
   */
  dumped(source: SettingsSource, { unsaved }: { unsaved: boolean }): StoredPart[] {
    if (!this.awaiting) return [];
    this.awaiting = false;
    this.changed();
    if (unsaved) return [];
    const parts: StoredPart[] = ['cab', ...FX_BLOCKS];
    parts.forEach((part) => this.unread.add(part));
    // Values already shown may be from before the load: only fresh reads count.
    this.held = new Held(this.withoutUnread({ ...source, cabSettings: null }));
    return parts;
  }

  /**
   * A Save of what is `live` goes out. Call what is returned once the pedal confirms
   * it; it does nothing if a Preset was loaded meanwhile.
   */
  saving(live: SettingsSource): () => void {
    const next = new Held(this.withoutUnread(live));
    this.saved = next;
    return () => {
      if (this.saved !== next) return;
      this.held = next;
      this.awaiting = false;
      this.changed();
    };
  }

  /** Hears of what the editor writes. */
  edited(action: Action): void {
    this.eachHeld((held) => held.edited(action));
    this.changed();
  }

  /** A read of an FX Block answered, and `now` is what is live. */
  readFx(block: FxBlock, now: LivePreset | null): void {
    this.unread.delete(block);
    if (now) this.eachHeld((held) => held.readFx(block, now));
    this.changed();
  }

  /** The same for the cab settings. */
  readCab(settings: CabSettings, now: LivePreset): void {
    this.unread.delete('cab');
    this.eachHeld((held) => held.readCab(settings, now));
    this.changed();
  }

  /** `part` could not be read, and what a later read finds is not taken for it. */
  giveUp(part: StoredPart): void {
    this.eachHeld((held) => held.giveUp(part));
    this.changed();
  }

  private withoutUnread(source: SettingsSource): SettingsSource {
    const fxBlocks = { ...source.preset.fxBlocks };
    for (const block of FX_BLOCKS) {
      if (this.unread.has(block)) fxBlocks[block] = { ...fxBlocks[block], values: null };
    }
    return {
      ...source,
      preset: { ...source.preset, fxBlocks },
      cabSettings: this.unread.has('cab') ? null : source.cabSettings,
    };
  }

  /** What is held, and what the Save under way would leave. */
  private eachHeld(tell: (held: Held) => void): void {
    if (this.held) tell(this.held);
    if (this.saved) tell(this.saved);
  }

  private release(): void {
    const waiting = [...this.waiters];
    this.waiters.clear();
    waiting.forEach((resolve) => resolve());
  }
}
