/**
 * What the user can do to the pedal, as plain data, so that the log can record it
 * and a replay can drive it again.
 */
import {
  assignFootswitch,
  bypassCapture,
  CodecError,
  deletePreset,
  fxModelById,
  loadCabSlot,
  loadCaptureSlot,
  movePreset,
  renamePreset,
  savePreset,
  selectCabSlot,
  selectCaptureSlot,
  selectPreset,
  setAmpKnob,
  setCabHighPass,
  setCabLevel,
  setCabLowPass,
  setCabMic,
  setCaptureVolume,
  setFxEnabled,
  setFxModel,
  setFxParam,
  setGateEnabled,
  setGateReduction,
  FX_BLOCKS,
  type AmpKnob,
  type Footswitches,
  type FxBlock,
  type LibraryChoice,
} from '../codec/index.ts';
import type { WriteJob } from './writeQueue.ts';

export type Action =
  | { type: 'selectPreset'; index: number }
  | { type: 'savePreset'; index: number; name: string }
  | { type: 'renamePreset'; index: number; name: string }
  | { type: 'movePreset'; from: number; to: number }
  | { type: 'deletePreset'; index: number }
  | { type: 'assignFootswitch'; slot: keyof Footswitches; index: number }
  | { type: 'setAmpKnob'; knob: AmpKnob; raw: number }
  | { type: 'setCaptureVolume'; db: number }
  | { type: 'setGateEnabled'; on: boolean }
  | { type: 'setGateReduction'; percent: number }
  | { type: 'selectCaptureSlot'; slot: number }
  | { type: 'bypassCapture' }
  /** 0 bypasses. */
  | { type: 'selectCabSlot'; slot: number }
  | { type: 'setCabLevel'; db: number }
  | { type: 'setCabHighPass'; hz: number }
  | { type: 'setCabLowPass'; hz: number }
  | { type: 'setCabMic'; cab: Parameters<typeof setCabMic>[0] }
  | { type: 'setFxEnabled'; block: FxBlock; on: boolean }
  | { type: 'setFxModel'; block: FxBlock; model: number }
  | { type: 'setFxParam'; block: FxBlock; model: number; param: number; value: number }
  | { type: 'loadCaptureSlot'; slot: number; item: LibraryChoice }
  | { type: 'loadCabSlot'; slot: number; item: LibraryChoice };

/** An action as a write, and what it makes stale. */
export type Write = Omit<WriteJob, 'frame'> & {
  frame: Uint8Array;
  /** May change which FX Blocks are on, so none is read before the next state dump. */
  unsafe?: boolean;
  /** Changes the Loaded Preset's live settings, leaving Unsaved Changes. */
  edits?: boolean;
  /** Gives up the Loaded Preset's Unsaved Changes. */
  discards?: boolean;
  /** The pedal does not echo writes: read the state again once they settle. */
  readBack?: boolean;
  rereadFx?: readonly FxBlock[];
  rereadCab?: boolean;
};

const edit = (key: string, frame: Uint8Array): Write => ({
  key,
  frame,
  edits: true,
  readBack: true,
});
const cabEdit = (key: string, frame: Uint8Array): Write => ({
  ...edit(key, frame),
  rereadCab: true,
});

/**
 * `null` when the pedal has not yet said enough to encode it. Throws `CodecError`
 * for values the protocol cannot carry.
 */
export function toWrite(
  action: Action,
  pedal: { firmware: string | null; footswitches: Footswitches | null },
): Write | null {
  switch (action.type) {
    case 'selectPreset': {
      const none = { a1: -1, b1: -1, a2: -1, b2: -1 };
      return {
        key: 'preset',
        barrier: true,
        frame: selectPreset(action.index, pedal.footswitches ?? none),
        unsafe: true,
        discards: true,
        readBack: true,
        // Loading the same Preset again brings back its stored values.
        rereadFx: FX_BLOCKS,
        rereadCab: true,
      };
    }
    // These two are answered, and the answer brings the read.
    case 'savePreset':
      return { frame: savePreset(action.index, action.name) };
    case 'renamePreset':
      return { frame: renamePreset(action.index, action.name) };
    case 'movePreset':
      return { frame: movePreset(action.from, action.to), unsafe: true, readBack: true };
    case 'deletePreset':
      return { frame: deletePreset(action.index), unsafe: true, readBack: true };
    case 'assignFootswitch':
      // Discards Unsaved Changes.
      return {
        frame: assignFootswitch(action.slot, action.index),
        unsafe: true,
        discards: true,
        readBack: true,
        rereadFx: FX_BLOCKS,
        rereadCab: true,
      };
    case 'setAmpKnob':
      return edit(`amp:${action.knob}`, setAmpKnob(action.knob, action.raw));
    case 'setCaptureVolume':
      return edit('captureVolume', setCaptureVolume(action.db));
    case 'setGateEnabled':
      return edit('gateEnabled', setGateEnabled(action.on));
    case 'setGateReduction':
      if (!pedal.firmware) return null;
      return edit('gateReduction', setGateReduction(action.percent, pedal.firmware));
    case 'selectCaptureSlot':
      return edit('captureSlot', selectCaptureSlot(action.slot));
    case 'bypassCapture':
      return edit('captureSlot', bypassCapture());
    case 'selectCabSlot':
      return { ...cabEdit('cabSlot', selectCabSlot(action.slot)), barrier: true };
    case 'setCabLevel':
      return cabEdit('cabLevel', setCabLevel(action.db));
    case 'setCabHighPass':
      return cabEdit('cabHighPass', setCabHighPass(action.hz));
    case 'setCabLowPass':
      return cabEdit('cabLowPass', setCabLowPass(action.hz));
    case 'setCabMic':
      return cabEdit('cabMic', setCabMic(action.cab));
    case 'setFxEnabled':
      return {
        ...edit(`fxEnabled:${action.block}`, setFxEnabled(action.block, action.on)),
        unsafe: true,
      };
    case 'setFxModel':
      // A Model change resets its parameters, so they must not overtake it.
      return {
        ...edit(`fxModel:${action.block}`, setFxModel(action.block, action.model)),
        barrier: true,
        unsafe: true,
      };
    case 'setFxParam': {
      const model = fxModelById(action.model);
      if (!model) throw new CodecError(`No Model ${action.model}`);
      const frame = setFxParam(action.block, model, action.param, action.value);
      const key = `fxParam:${action.block}:${action.model}:${action.param}`;
      return { ...edit(key, frame), rereadFx: [action.block] };
    }
    case 'loadCaptureSlot':
      // The pedal reports Unsaved Changes for a Capture, not for a Cab/IR.
      return { frame: loadCaptureSlot(action.slot, action.item), edits: true, readBack: true };
    case 'loadCabSlot':
      return {
        frame: loadCabSlot(action.slot, action.item),
        readBack: true,
        rereadCab: true,
      };
  }
}
