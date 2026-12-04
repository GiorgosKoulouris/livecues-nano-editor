import { useState } from 'react';
import { SLOTS_PER_BANK, type LoadedPreset } from '../../codec';
import type { Action, EditorState, Session } from '../../session';

/** An edit of the Loaded Preset: what to send, and what it changes. */
export type Edit = { action: Action; apply: (preset: LoadedPreset) => LoadedPreset };
export type OnEdit = (control: string, edit: Edit) => void;

/**
 * The Loaded Preset as the controls show it. The pedal does not echo writes, so the
 * user's edits are laid over it until the pedal has reported on them.
 */
export function useLivePreset(session: Session, state: EditorState) {
  const { loadedPreset, unreportedEdit } = state;
  /** The latest edit of each control. */
  const [edits, setEdits] = useState<Record<string, Edit['apply']>>({});
  if (!unreportedEdit && Object.keys(edits).length > 0) setEdits({});

  const preset =
    loadedPreset && Object.values(edits).reduce((shown, apply) => apply(shown), loadedPreset);

  // A bypassed Capture names no Capture Slot, so the one to come back to is remembered.
  const [last, setLast] = useState<{ index: number; slot: number } | null>(null);
  const slot = preset?.capture.slot;
  if (preset && typeof slot === 'number' && (last?.index !== preset.index || last.slot !== slot)) {
    setLast({ index: preset.index, slot });
  }
  // Without one, as for a Preset stored bypassed: the first of its bank.
  const lastCaptureSlot =
    last && last.index === preset?.index
      ? last.slot
      : ((preset?.capture.bank ?? 1) - 1) * SLOTS_PER_BANK + 1;

  const edit: OnEdit = (control, { action, apply }) => {
    if (session.perform(action)) setEdits((before) => ({ ...before, [control]: apply }));
  };

  return { preset, lastCaptureSlot, edit };
}
