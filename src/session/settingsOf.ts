/** The Loaded Preset's settings as one object, and how they are put together. */
import {
  FX_BLOCKS,
  type AmpKnob,
  type CabName,
  type CabSettings,
  type FxBlock,
  type SlotChoice,
} from '../codec/index.ts';
import type { LivePreset } from './store.ts';

export type PresetSettings = {
  /** `reduction` in percent. */
  gate: { enabled: boolean; reduction: number | null };
  /** `slot` is 1–25; `name` is what it held. */
  capture: { slot: SlotChoice; name: string | null; volumeDb: number };
  /** Raw, 0–255. */
  amp: Record<AmpKnob, number>;
  /** `slot` is 1–5. The values are `null` while the Cab/IR is bypassed. */
  cabIr: {
    slot: SlotChoice;
    name: string | null;
    fullName: string | null;
    level: number | null;
    highPass: number | null;
    lowPass: number | null;
    factory?: { mic: string; position: number };
  };
  /** `values` as in `FxBlockState`; left out where they were not read. */
  fxBlocks: Partial<Record<FxBlock, { model: number; enabled: boolean; values?: number[] }>>;
};

const rounded = (value: number | null, decimals: number) =>
  value === null ? null : Number(value.toFixed(decimals));

/** What the settings are put together from. */
export type SettingsSource = {
  preset: LivePreset;
  cabSettings: CabSettings | null;
  captureSlots: readonly string[] | null;
  cabSlots: readonly CabName[] | null;
};

export function settingsOf(
  { preset, cabSettings, captureSlots, cabSlots }: SettingsSource,
  values: ReadonlyMap<FxBlock, readonly number[]>,
): PresetSettings {
  const { gate, capture, amp, cabIr, fxBlocks } = preset;
  const cab = cabIr.slot === null ? null : cabSettings;
  const slotCab = typeof cabIr.slot === 'number' ? cabSlots?.[cabIr.slot - 1] : undefined;
  const slotCapture =
    typeof capture.slot === 'number' ? captureSlots?.[capture.slot - 1] : undefined;
  return {
    gate: { ...gate },
    capture: {
      slot: capture.slot,
      name: slotCapture ?? capture.name,
      // Read back through the pedal's curve, a value comes a hair off.
      volumeDb: rounded(capture.volumeDb, 3)!,
    },
    amp: { ...amp },
    cabIr: {
      slot: cabIr.slot,
      name: slotCab?.shortName ?? cabIr.name,
      fullName: slotCab?.fullName ?? null,
      level: rounded(cab?.level ?? null, 1),
      highPass: cab?.highPass ?? null,
      lowPass: cab?.lowPass ?? null,
      ...(cab?.factory && {
        factory: { mic: cab.factory.mic, position: cab.factory.position },
      }),
    },
    fxBlocks: Object.fromEntries(
      FX_BLOCKS.map((block) => {
        const { model, enabled } = fxBlocks[block];
        const read = values.get(block);
        return [block, { model, enabled, ...(read && { values: [...read] }) }];
      }),
    ),
  };
}
