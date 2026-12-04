/**
 * What a message from the pedal asks of a session, apart from the state `next`
 * keeps: whom it answers and what it makes stale.
 *
 * From the AJs Creations protocol notes and traces (MIT, AJs Creations) and
 * DrD85/nano-cortex-editor (MIT, Dominik Schmidt).
 */
import { messageFromBytes } from './frame.ts';
import { messageTypeName, MessageType as T } from './messageTypes.ts';
import { decodeMessage } from './messages.ts';

export type Signal =
  /** The reply to a read. */
  | { kind: 'reply'; to: 'deviceInfo' | 'library' | 'cabSettings' | 'fxParams' }
  /** A state dump, which the pedal may also send unasked; `presets`: it lists them. */
  | { kind: 'reply'; to: 'state'; presets: boolean }
  /** The pedal loaded a Preset itself. It waits for `ackPresetChange`. */
  | { kind: 'presetChanged'; index: number }
  /** Something on the pedal changed without saying what: read the state again. */
  | { kind: 'stateChanged' }
  /** A Save, Rename, Move or Delete was answered: the Preset names may differ. */
  | { kind: 'presetsChanged'; ok: boolean }
  /** A slot load was answered: the names in the slots may differ. */
  | { kind: 'slotsChanged'; ok: boolean }
  /** The Tuner was switched or set: by the pedal, or the echo of the editor's write. */
  | { kind: 'tuner'; on: boolean }
  /** The pedal answered a tempo write, or its tempo was changed on it. */
  | { kind: 'tempo' }
  | { kind: 'other' };

/** The status of an accepted Save, Rename, Move, Delete (1) and slot load (1). */
const OK = 1;

/** `message` as `Reassembler` returns it. Throws `CodecError` when malformed. */
export function readSignal(message: Uint8Array): Signal {
  const decoded = decodeMessage(messageFromBytes(message));
  switch (decoded?.type) {
    case T.DeviceInfoResponse:
      return { kind: 'reply', to: 'deviceInfo' };
    case T.StateResponse:
      return { kind: 'reply', to: 'state', presets: decoded.value.presets !== undefined };
    case T.RetrieveLibraryContentResponse:
      return { kind: 'reply', to: 'library' };
    case T.CabSettingsResponse:
      return { kind: 'reply', to: 'cabSettings' };
    case T.FxParameterReadResponse:
      return { kind: 'reply', to: 'fxParams' };
    case T.SetPresetSlotsRequest: {
      const index = decoded.value.presetIndex ?? 0;
      return index === -1 ? { kind: 'other' } : { kind: 'presetChanged', index };
    }
    case T.BypassControl:
      return decoded.value.slot === undefined ? { kind: 'stateChanged' } : { kind: 'other' };
    case T.TunerMode:
      return { kind: 'tuner', on: decoded.value.on ?? false };
    case T.TempoScreen:
      return decoded.value.event ? { kind: 'tempo' } : { kind: 'other' };
    case T.SavePresetResponse:
    case T.RenamePresetResponse:
    case T.DeletePresetResponse:
    case T.MovePresetResponse:
      return { kind: 'presetsChanged', ok: decoded.value.status === OK };
    case T.SetCabinetSlotContentResponse:
    case T.SetCaptureSlotContentResponse:
      return { kind: 'slotsChanged', ok: decoded.value.status === OK };
    default: {
      // 27 and 73 come with capture mode on the pedal (TRACE §2.10).
      const { type } = messageFromBytes(message);
      return type === T.Button || type === T.StartCapture
        ? { kind: 'stateChanged' }
        : { kind: 'other' };
    }
  }
}

/** The type of a message, or of a whole frame, by name. For the log. */
export function messageName(message: Uint8Array): string {
  return messageTypeName(messageFromBytes(message).type);
}
