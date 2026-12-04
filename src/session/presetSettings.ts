/**
 * The Loaded Preset's settings as one object: reading them all, and applying them as
 * Unsaved Changes (ADR 0004). Preset Files and Snapshot restore use both.
 *
 * Sequence after DrD85/nano-cortex-editor `readPresetForFile` and `importPresetData`
 * (MIT, Dominik Schmidt).
 */
import {
  AMP_KNOBS,
  FX_BLOCKS,
  fxModelById,
  type AmpKnob,
  type CabName,
  type CabSettings,
  type FxBlock,
  type SlotChoice,
} from '../codec/index.ts';
import type { Session } from './session.ts';
import type { EditorState, LivePreset } from './store.ts';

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

const TIMING = { poll: 50, read: 15_000, fxRead: 5000, reply: 8000 } as const;

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Thrown once the Loaded Preset is no longer the one that was being worked on. */
class Interrupted extends Error {}

/**
 * Follows the Loaded Preset in slot `index`: a Preset change or a lost connection,
 * even one that is over again, interrupts.
 */
function follow(session: Session, index: number) {
  let lost = false;
  const look = () => {
    const { connection, loadedPreset, loadingPreset } = session.store.getState();
    lost ||= connection !== 'connected' || loadedPreset?.index !== index || loadingPreset !== null;
  };
  const stop = session.store.subscribe(look);
  look();

  const preset = (): LivePreset => {
    if (lost) throw new Interrupted();
    return session.store.getState().loadedPreset!;
  };
  /** `false` if `ready` did not come true in time. */
  const until = async (ready: (state: EditorState) => boolean, timeout: number) => {
    for (let waited = 0; ; waited += TIMING.poll) {
      preset();
      if (ready(session.store.getState())) return true;
      if (waited >= timeout) return false;
      await delay(TIMING.poll);
    }
  };
  const perform = (action: Parameters<Session['perform']>[0]) => {
    preset();
    if (!session.perform(action)) throw new Interrupted();
  };
  return { stop, preset, until, perform };
}

/** Whether an FX Block's values can be read, once it is on. */
const hasParams = (model: number) => !!fxModelById(model)?.params.length;

/** The FX Blocks that would have to be switched on to be read. */
export const offBlocksToRead = (preset: LivePreset): FxBlock[] =>
  FX_BLOCKS.filter((b) => !preset.fxBlocks[b].enabled && hasParams(preset.fxBlocks[b].model));

/** All the editor shows of the Loaded Preset has arrived. */
function isRead({ loadedPreset, cabSettings, captureSlots, cabSlots }: EditorState): boolean {
  if (!loadedPreset || !captureSlots || !cabSlots) return false;
  if (loadedPreset.cabIr.slot !== null && !cabSettings) return false;
  return FX_BLOCKS.every((block) => {
    const { enabled, model, values } = loadedPreset.fxBlocks[block];
    return !enabled || values !== null || !hasParams(model);
  });
}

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

/**
 * Reads every setting of the Loaded Preset. With `readOffBlocks`, each FX Block that
 * is off is switched on, read and switched off again, which leaves Unsaved Changes.
 * `unread` are those that did not answer. `null` if the Preset or the connection
 * went away, or the settings never all arrived.
 */
export async function readSettings(
  session: Session,
  { readOffBlocks }: { readOffBlocks: boolean },
): Promise<{ settings: PresetSettings; unread: FxBlock[] } | null> {
  const index = session.store.getState().loadedPreset?.index;
  if (index === undefined) return null;
  const { stop, preset, until, perform } = follow(session, index);
  try {
    if (!(await until(isRead, TIMING.read))) return null;
    const values = new Map<FxBlock, readonly number[]>();
    for (const block of FX_BLOCKS) {
      const read = preset().fxBlocks[block].values;
      if (read) values.set(block, read);
    }
    const unread: FxBlock[] = [];
    for (const block of readOffBlocks ? offBlocksToRead(preset()) : []) {
      // Switched on at the pedal meanwhile, it is the user's, and stays on.
      const wasOff = !preset().fxBlocks[block].enabled;
      if (wasOff) perform({ type: 'setFxEnabled', block, on: true });
      await until((s) => !!s.loadedPreset!.fxBlocks[block].values, TIMING.fxRead);
      const read = preset().fxBlocks[block].values;
      if (read) values.set(block, read);
      else unread.push(block);
      if (wasOff) perform({ type: 'setFxEnabled', block, on: false });
    }
    await until(() => !session.sendingEdits, TIMING.reply);
    preset();
    const state = session.store.getState();
    const source = { ...state, preset: state.loadedPreset! };
    return { settings: settingsOf(source, values), unread };
  } catch (error) {
    if (error instanceof Interrupted) return null;
    throw error;
  } finally {
    stop();
  }
}

export type MicChange = { slot: number; cab: string; mic: string; position: number };

export type ApplyWarning =
  | { kind: 'captureName' | 'cabName'; slot: number; expected: string; actual: string }
  /** Taken straight from the Library, which no live edit can select. */
  | { kind: 'captureLibrary' | 'cabLibrary'; name: string | null }
  | { kind: 'fxMissing' | 'fxUnknown'; block: FxBlock }
  /** The Cab Slot was loaded again, or kept, or the load failed. */
  | ({ kind: 'micLoaded' | 'micKept' | 'micFailed' } & MicChange)
  /** The Cab Slot's own mic could not be compared: another cab, or no factory cab. */
  | { kind: 'micUnset'; mic: string; position: number };

export type ApplyOptions = {
  /** Setting a mic or position changes the Cab Slot for every Preset that uses it. */
  confirmMic: (change: MicChange) => Promise<boolean>;
};

/** `done` is `false` if it stopped part way: the Preset or the connection went away. */
export type ApplyResult = { done: boolean; warnings: ApplyWarning[] };

/** Loads the stored Preset again, and waits for it. */
async function reload(session: Session, index: number): Promise<boolean> {
  if (!session.perform({ type: 'selectPreset', index })) return false;
  for (let waited = 0; waited <= TIMING.reply; waited += TIMING.poll) {
    await delay(TIMING.poll);
    const { loadingPreset, loadedPreset, unsavedChanges } = session.store.getState();
    if (loadingPreset === null && !unsavedChanges) return loadedPreset?.index === index;
  }
  return false;
}

/**
 * Applies `settings` to the Loaded Preset through the live edits, leaving Unsaved
 * Changes; nothing is saved. Unsaved Changes already there are given up first, so
 * call it past the Unsaved Changes guard.
 */
export async function applySettings(
  session: Session,
  settings: PresetSettings,
  { confirmMic }: ApplyOptions,
): Promise<ApplyResult> {
  const warnings: ApplyWarning[] = [];
  const { loadedPreset, unsavedChanges } = session.store.getState();
  const index = loadedPreset?.index;
  if (index === undefined || (unsavedChanges && !(await reload(session, index)))) {
    return { done: false, warnings };
  }
  const { stop, preset, until, perform } = follow(session, index);
  try {
    if (!(await until(isRead, TIMING.read))) return { done: false, warnings };
    // An edit made before the stored settings are in would keep them from the Snapshot.
    await until(() => !session.readingStored, TIMING.reply);
    const { captureSlots, cabSlots } = session.store.getState();
    const { capture, cabIr, amp, gate } = settings;

    if (capture.slot === null) perform({ type: 'bypassCapture' });
    else if (capture.slot === 'library') {
      warnings.push({ kind: 'captureLibrary', name: capture.name });
    } else {
      const actual = captureSlots![capture.slot - 1] ?? '';
      if (capture.name !== null && capture.name !== actual) {
        const expected = capture.name;
        warnings.push({ kind: 'captureName', slot: capture.slot, expected, actual });
      }
      perform({ type: 'selectCaptureSlot', slot: capture.slot });
    }
    perform({ type: 'setCaptureVolume', db: capture.volumeDb });
    for (const knob of AMP_KNOBS) perform({ type: 'setAmpKnob', knob, raw: amp[knob] });
    if (gate.reduction !== null) perform({ type: 'setGateReduction', percent: gate.reduction });
    perform({ type: 'setGateEnabled', on: gate.enabled });

    if (cabIr.slot === 'library') warnings.push({ kind: 'cabLibrary', name: cabIr.name });
    else if (cabIr.slot === null) perform({ type: 'selectCabSlot', slot: 0 });
    else {
      const slot = cabIr.slot;
      const actual = cabSlots![slot - 1]?.shortName ?? '';
      const matches = cabIr.name === null || cabIr.name === actual;
      if (!matches) {
        warnings.push({ kind: 'cabName', slot, expected: cabIr.name!, actual });
      }
      perform({ type: 'selectCabSlot', slot });
      // Its settings say which mic it has.
      await until((s) => s.cabSettings !== null, TIMING.reply);
      const now = session.store.getState().cabSettings?.factory;
      const wanted = cabIr.factory;
      // Another cab's mic is not this one's to set.
      if (wanted && (!matches || !now)) warnings.push({ kind: 'micUnset', ...wanted });
      else if (wanted && now) {
        if (wanted.mic !== now.mic || wanted.position !== now.position) {
          const change = { slot, cab: actual, ...wanted };
          const yes = await confirmMic(change);
          preset();
          let kind: 'micLoaded' | 'micKept' | 'micFailed' = 'micKept';
          if (yes) {
            const failures = session.failedSlotLoads;
            const { libraryIndex, name } = now;
            perform({ type: 'setCabMic', index: libraryIndex, name, ...wanted, slot });
            // The slot is selected again once the load is answered; the values go after.
            const answered = await until(() => !session.loadingSlot, TIMING.reply);
            const loaded = answered && session.failedSlotLoads === failures;
            kind = loaded ? 'micLoaded' : 'micFailed';
          }
          warnings.push({ kind, ...change });
        }
      }
      const { level, highPass, lowPass } = cabIr;
      if (level !== null) perform({ type: 'setCabLevel', db: level });
      if (highPass !== null) perform({ type: 'setCabHighPass', hz: highPass });
      if (lowPass !== null) perform({ type: 'setCabLowPass', hz: lowPass });
    }

    for (const block of FX_BLOCKS) {
      const fx = settings.fxBlocks[block];
      if (!fx) {
        // No known message empties an FX Block (spec §8).
        warnings.push({ kind: 'fxMissing', block });
        continue;
      }
      const { model, enabled, values } = fx;
      const changes = preset().fxBlocks[block].model !== model;
      if (changes && !fxModelById(model)) {
        warnings.push({ kind: 'fxUnknown', block });
        continue;
      }
      if (changes) perform({ type: 'setFxModel', block, model });
      if (fxModelById(model)) {
        values?.forEach((value, param) =>
          perform({ type: 'setFxParam', block, model, param, value }),
        );
      }
      perform({ type: 'setFxEnabled', block, on: enabled });
    }
    // Done only once all of it has gone to this Preset.
    if (!(await until(() => !session.sendingEdits, TIMING.reply))) {
      return { done: false, warnings };
    }
    return { done: true, warnings };
  } catch (error) {
    if (error instanceof Interrupted) return { done: false, warnings };
    throw error;
  } finally {
    stop();
  }
}
