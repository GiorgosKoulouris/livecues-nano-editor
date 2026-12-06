/**
 * Exporting the Loaded Preset and applying a Preset File or a Snapshot to it, as flows
 * that ask the user through one `ask` and say what happened as data. The editor draws
 * the questions and the outcomes; it makes no decision about the sequence.
 */
import type { FxBlock } from '../codec/index.ts';
import {
  applySettings,
  offBlocksToRead,
  readSettings,
  type ApplyWarning,
  type MicChange,
  type PresetSettings,
} from './presetSettings.ts';
import type { Session } from './session.ts';
import type { StoredPart } from './baseline.ts';

export type Question =
  /** Switching an FX Block that is off on, to read it, changes the Preset until it is off again. */
  | { kind: 'readOffBlocks'; count: number }
  /** Setting a mic or position changes the Cab Slot for every Preset that uses it. */
  | { kind: 'loadMic'; change: MicChange };

type ReadOffBlocks = Extract<Question, { kind: 'readOffBlocks' }>;
type LoadMic = Extract<Question, { kind: 'loadMic' }>;
export type Answer = 'yes' | 'no' | 'cancel';
/** Only the off-block question may be answered `cancel`. */
export type Ask = {
  (question: ReadOffBlocks): Promise<Answer>;
  (question: LoadMic): Promise<'yes' | 'no'>;
};

export type ExportOutcome =
  | {
      kind: 'exported';
      settings: PresetSettings;
      name: string;
      firmware: string;
      /** The FX Blocks that were asked for but did not answer. */
      unread: FxBlock[];
    }
  | { kind: 'cancelled' }
  /** The Preset or the connection went away, or its settings never all arrived. */
  | { kind: 'failed' };

export async function exportPreset(session: Session, ask: Ask): Promise<ExportOutcome> {
  const preset = session.store.getState().loadedPreset;
  if (!preset) return { kind: 'failed' };
  const count = offBlocksToRead(preset).length;
  let readOffBlocks = false;
  if (count > 0) {
    const answer = await ask({ kind: 'readOffBlocks', count });
    if (answer === 'cancel') return { kind: 'cancelled' };
    // The question was about one Preset.
    if (session.store.getState().loadedPreset?.index !== preset.index) return { kind: 'failed' };
    readOffBlocks = answer === 'yes';
  }
  const name = session.presetName(preset.index);
  const read = await readSettings(session, { readOffBlocks });
  const { firmware } = session.store.getState();
  if (!read || !firmware) return { kind: 'failed' };
  return { kind: 'exported', settings: read.settings, name, firmware, unread: read.unread };
}

export type ApplyOutcome = {
  kind: 'applied';
  /** `false` if it stopped part way: the Preset or the connection went away. */
  done: boolean;
  warnings: ApplyWarning[];
  /** What a Snapshot being restored lacked, as it came in. */
  missing?: StoredPart[];
};

/**
 * Applies a Preset File's or a Snapshot's settings to the Loaded Preset as Unsaved
 * Changes. Call it past the Unsaved Changes guard.
 */
export async function applyFile(
  session: Session,
  { settings, missing }: { settings: PresetSettings; missing?: StoredPart[] },
  ask: Ask,
): Promise<ApplyOutcome> {
  const { done, warnings } = await applySettings(session, settings, {
    confirmMic: async (change) => (await ask({ kind: 'loadMic', change })) === 'yes',
  });
  return { kind: 'applied', done, warnings, ...(missing && { missing }) };
}
