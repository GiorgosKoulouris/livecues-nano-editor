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
  setCaptureVolume,
  setFxEnabled,
  setFxModel,
  setFxParam,
  setGateEnabled,
  setGateReduction,
  tunerOff,
  tunerOn,
  FX_BLOCKS,
  SLOTS_PER_BANK,
  type AmpKnob,
  type CabSettings,
  type Footswitches,
  type FxBlock,
  type FxBlockState,
  type LibraryChoice,
  type NanoCortexState,
} from '../codec/index.ts';
import type { LivePreset } from './store.ts';
import type { TempoAction } from './tempo.ts';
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
  /** A factory cab goes into its Cab Slot again, with this mic and position (1–6). */
  | { type: 'setCabMic'; slot: number; index: number; name: string; mic: string; position: number }
  | { type: 'setFxEnabled'; block: FxBlock; on: boolean }
  | { type: 'setFxModel'; block: FxBlock; model: number }
  | { type: 'setFxParam'; block: FxBlock; model: number; param: number; value: number }
  | { type: 'loadCaptureSlot'; slot: number; item: LibraryChoice }
  | { type: 'loadCabSlot'; slot: number; item: LibraryChoice }
  /** `live`: the editor opened the Tuner, not the pedal. */
  | { type: 'tunerOn'; reference: number; muted: boolean; live: boolean }
  | { type: 'tunerOff' }
  // These are sequences of writes, which `TempoControl` makes.
  | TempoAction;

/** The pedal does not echo writes, so this stands in until it reports. */
export type Prediction = (preset: LivePreset) => LivePreset;

/** For what the Loaded Preset does not carry. */
const noChange: Prediction = (preset) => preset;

const gate =
  (change: Partial<LivePreset['gate']>): Prediction =>
  (p) => ({ ...p, gate: { ...p.gate, ...change } });
const capture =
  (change: Partial<LivePreset['capture']>): Prediction =>
  (p) => ({ ...p, capture: { ...p.capture, ...change } });
const cabIr =
  (change: Partial<LivePreset['cabIr']>): Prediction =>
  (p) => ({ ...p, cabIr: { ...p.cabIr, ...change } });
const fxBlock =
  (block: FxBlock, change: (fx: FxBlockState) => Partial<FxBlockState>): Prediction =>
  (p) => {
    const fx = p.fxBlocks[block];
    return { ...p, fxBlocks: { ...p.fxBlocks, [block]: { ...fx, ...change(fx) } } };
  };

export type SlotSelection = { type: 'selectCaptureSlot' | 'selectCabSlot'; slot: number };

/** An action as a write, and what it makes stale. */
export type Write = Omit<WriteJob, 'frame'> & {
  frame: Uint8Array;
  /** May change which FX Blocks are on, so none is read before the next state dump. */
  unsafe?: boolean;
  /**
   * For a write that changes the Loaded Preset's live settings, leaving Unsaved
   * Changes: what it is expected to do to the Loaded Preset.
   */
  predict?: Prediction;
  /** `predict` is of this FX Block's values, which no state dump carries. */
  predictFx?: FxBlock;
  /** Gives up the Loaded Preset's Unsaved Changes. */
  discards?: boolean;
  /** The pedal does not echo writes: read the state again once they settle. */
  readBack?: boolean;
  rereadFx?: readonly FxBlock[];
  rereadCab?: boolean;
  /** As `predict`, for the cab settings, which have their own read. */
  predictCab?: (settings: CabSettings) => CabSettings;
  /** For a slot load: the slot to select once the pedal has answered it. */
  selectAfter?: SlotSelection;
};

const edit = (key: string, frame: Uint8Array, predict: Prediction): Write => ({
  key,
  frame,
  predict,
  readBack: true,
});
const cabEdit = (key: string, frame: Uint8Array, predict = noChange): Write => ({
  ...edit(key, frame, predict),
  rereadCab: true,
});
const cabValue = (key: string, frame: Uint8Array, change: Partial<CabSettings>): Write => ({
  ...cabEdit(key, frame),
  predictCab: (settings) => ({ ...settings, ...change }),
});

/**
 * `null` when the pedal has not yet said enough to encode it. Throws `CodecError`
 * for values the protocol cannot carry.
 */
export function toWrite(
  action: Exclude<Action, TempoAction>,
  pedal: Pick<NanoCortexState, 'firmware' | 'footswitches' | 'captureSlots' | 'cabSlots'>,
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
    // Either may change what the Loaded Preset's slot holds: read all of it again.
    case 'movePreset':
      return {
        frame: movePreset(action.from, action.to),
        unsafe: true,
        readBack: true,
        rereadFx: FX_BLOCKS,
        rereadCab: true,
      };
    case 'deletePreset':
      return {
        frame: deletePreset(action.index),
        unsafe: true,
        readBack: true,
        rereadFx: FX_BLOCKS,
        rereadCab: true,
      };
    case 'assignFootswitch':
      // Discards Unsaved Changes.
      return {
        frame: assignFootswitch(action.slot, action.index),
        // The edits made before it must not be merged with any made after.
        barrier: true,
        unsafe: true,
        discards: true,
        readBack: true,
        rereadFx: FX_BLOCKS,
        rereadCab: true,
      };
    case 'setAmpKnob': {
      const { knob, raw } = action;
      return edit(`amp:${knob}`, setAmpKnob(knob, raw), (p) => ({
        ...p,
        amp: { ...p.amp, [knob]: raw },
      }));
    }
    case 'setCaptureVolume':
      return edit('captureVolume', setCaptureVolume(action.db), capture({ volumeDb: action.db }));
    case 'setGateEnabled':
      return edit('gateEnabled', setGateEnabled(action.on), gate({ enabled: action.on }));
    case 'setGateReduction':
      if (!pedal.firmware) return null;
      return edit(
        'gateReduction',
        setGateReduction(action.percent, pedal.firmware),
        gate({ reduction: action.percent }),
      );
    case 'selectCaptureSlot': {
      const { slot } = action;
      const bank = Math.ceil(slot / SLOTS_PER_BANK);
      const name = pedal.captureSlots?.[slot - 1] ?? null;
      return edit('captureSlot', selectCaptureSlot(slot), capture({ bank, slot, name }));
    }
    case 'bypassCapture':
      return edit('captureSlot', bypassCapture(), capture({ slot: null, name: null }));
    case 'selectCabSlot': {
      const slot = action.slot || null;
      const name = pedal.cabSlots?.[action.slot - 1]?.shortName ?? null;
      const predict = cabIr({ slot, enabled: slot !== null, name });
      return { ...cabEdit('cabSlot', selectCabSlot(action.slot), predict), barrier: true };
    }
    case 'setCabLevel':
      return cabValue('cabLevel', setCabLevel(action.db), { level: action.db });
    case 'setCabHighPass':
      return cabValue('cabHighPass', setCabHighPass(action.hz), { highPass: action.hz });
    case 'setCabLowPass':
      return cabValue('cabLowPass', setCabLowPass(action.hz), { lowPass: action.hz });
    case 'setCabMic': {
      const { slot, index, name, mic, position } = action;
      const item = { source: 'factory', index, name, mic: { name: mic, position } } as const;
      // The type-94 mic write is not heard on a pedal (spec §6). No key: each load is answered.
      return {
        frame: loadCabSlot(slot, item),
        predict: noChange,
        predictCab: (settings) =>
          settings.factory
            ? { ...settings, factory: { ...settings.factory, mic, position } }
            : settings,
        readBack: true,
        rereadCab: true,
        selectAfter: { type: 'selectCabSlot', slot },
      };
    }
    case 'setFxEnabled': {
      const { block, on } = action;
      const predict = fxBlock(block, ({ values }) => ({
        enabled: on,
        values: on ? values : null,
      }));
      return { ...edit(`fxEnabled:${block}`, setFxEnabled(block, on), predict), unsafe: true };
    }
    case 'setFxModel': {
      const { block, model } = action;
      const predict = fxBlock(block, (fx) => (fx.model === model ? {} : { model, values: null }));
      // A Model change resets its parameters, so they must not overtake it.
      return {
        ...edit(`fxModel:${block}`, setFxModel(block, model), predict),
        barrier: true,
        unsafe: true,
        // Chosen away and back before a dump, the Model looks unchanged but is reset.
        rereadFx: [block],
      };
    }
    case 'setFxParam': {
      const { block, param, value } = action;
      const model = fxModelById(action.model);
      if (!model) throw new CodecError(`No Model ${action.model}`);
      const frame = setFxParam(block, model, param, value);
      const key = `fxParam:${block}:${action.model}:${param}`;
      const predict = fxBlock(block, (fx) =>
        fx.model === action.model && fx.values ? { values: fx.values.with(param, value) } : {},
      );
      return { ...edit(key, frame, predict), predictFx: block, rereadFx: [block] };
    }
    case 'loadCaptureSlot':
      // The pedal reports Unsaved Changes for a Capture, not for a Cab/IR.
      return {
        frame: loadCaptureSlot(action.slot, action.item),
        predict: noChange,
        readBack: true,
        selectAfter: { type: 'selectCaptureSlot', slot: action.slot },
      };
    // Neither touches the Loaded Preset. Only the latest settings are of use.
    case 'tunerOn': {
      const { reference, muted, live } = action;
      return { key: 'tuner', barrier: false, frame: tunerOn({ reference, muted, live }) };
    }
    case 'tunerOff':
      return { frame: tunerOff() };
    case 'loadCabSlot':
      return {
        frame: loadCabSlot(action.slot, action.item),
        readBack: true,
        rereadCab: true,
        selectAfter: { type: 'selectCabSlot', slot: action.slot },
      };
  }
}
