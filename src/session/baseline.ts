/**
 * The stored baseline: the Loaded Preset's settings as its slot holds them (spec §8,
 * Snapshots). It starts from a state without Unsaved Changes; the cab settings and
 * the FX Block values have their own reads, and are filled in as those answer.
 */
import {
  FX_BLOCKS,
  fxModelById,
  type CabName,
  type CabSettings,
  type FxBlock,
} from '../codec/index.ts';
import type { Action } from './actions.ts';
import { settingsOf, type PresetSettings, type SettingsSource } from './presetSettings.ts';
import type { LivePreset } from './store.ts';

const CAB_EDITS: ReadonlySet<Action['type']> = new Set<Action['type']>([
  'selectCabSlot',
  'setCabLevel',
  'setCabHighPass',
  'setCabLowPass',
  'setCabMic',
  'loadCabSlot',
]);

export class Baseline {
  private readonly source: SettingsSource;
  private readonly values = new Map<FxBlock, readonly number[]>();
  /** What the editor changed before it was filled in: a read now gives the edit. */
  private readonly closed = new Set<FxBlock | 'cab'>();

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

  /** Whether a read is still to fill something in. */
  get pending(): boolean {
    const { preset, cabSettings } = this.source;
    if (preset.cabIr.slot !== null && !cabSettings && !this.closed.has('cab')) return true;
    return FX_BLOCKS.some((block) => {
      const { enabled, model } = preset.fxBlocks[block];
      const wanted = enabled && !!fxModelById(model)?.params.length;
      return wanted && !this.values.has(block) && !this.closed.has(block);
    });
  }

  /** Hears of what the editor writes. */
  edited(action: Action): void {
    if (action.type === 'setFxModel' || action.type === 'setFxParam') {
      this.closed.add(action.block);
    }
    if (CAB_EDITS.has(action.type)) this.closed.add('cab');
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
