/**
 * What the editor writes to C304, with the fields (and explicit zeroes) each write
 * carries in the sources. Each returns one frame.
 *
 * Ported from DrD85/nano-cortex-editor (MIT, Dominik Schmidt) and the AJs Creations
 * editors, protocol notes and traces (MIT, AJs Creations).
 */
import { CodecError } from './errors.ts';
import { fxEnableSlot, fxSlot, paramToTravel, type FxBlock, type FxModel } from './fx.ts';
import { MessageType as T } from './messageTypes.ts';
import { encodeFrame, type MessageValue } from './messages.ts';
import {
  ampRaw,
  cabFilterToTravel,
  cabLevelToTravel,
  captureDbToRaw,
  clamp,
  gatePercentToRaw,
  METRONOME_VOLUME,
  tempoRange,
} from './values.ts';

export const AMP_KNOBS = ['gain', 'level', 'bass', 'mid', 'treble'] as const;
export type AmpKnob = (typeof AMP_KNOBS)[number];

/** Preset indices (0-based) on Footswitch Slots A1, B1, A2 and B2. */
export type Footswitches = { a1: number; b1: number; a2: number; b2: number };
export const FOOTSWITCHES = ['a1', 'b1', 'a2', 'b2'] as const;

/** The metadata request: the state plus the capture, Preset and IR lists. */
export const metadataRequest = () => encodeFrame(T.StateRequest, { action: 3 });
/** The state without the lists. */
export const stateRequest = () =>
  encodeFrame(T.StateRequest, { action: 3, omitPresets: 1, omitCaptures: 1, omitIrs: 1 });
/** The state with the Preset list only. */
export const presetListRequest = () =>
  encodeFrame(T.StateRequest, { action: 3, omitPresets: 0, omitCaptures: 1, omitIrs: 1 });

export const deviceInfoRequest = (unixSeconds: number) =>
  encodeFrame(T.DeviceInfoRequest, { action: 3, unixTime: unixSeconds });
export const keepAlive = () => encodeFrame(T.KeepAliveRequest, { action: 3 });

function footswitchFields(slots: Footswitches) {
  return {
    footswitchA1: slots.a1,
    footswitchB1: slots.b1,
    footswitchA2: slots.a2,
    footswitchB2: slots.b2,
  };
}
const UNCHANGED: Footswitches = { a1: -1, b1: -1, a2: -1, b2: -1 };

/** Loads a Preset. `footswitches` are the pedal's, to name the slot that holds it. */
export function selectPreset(index: number, footswitches: Footswitches) {
  const held = FOOTSWITCHES.findIndex((key) => footswitches[key] === index);
  return encodeFrame(T.SetPresetSlotsRequest, {
    context: 0,
    presetIndex: index,
    ...footswitchFields(UNCHANGED),
    currentSlot: held === -1 ? 4 : held,
  });
}

/** Puts a Preset on a Footswitch Slot. The pedal discards Unsaved Changes. */
export function assignFootswitch(slot: keyof Footswitches, presetIndex: number) {
  return encodeFrame(T.SetPresetSlotsRequest, {
    context: 0,
    presetIndex: -1,
    ...footswitchFields({ ...UNCHANGED, [slot]: presetIndex }),
    currentSlot: 0,
  });
}

/** Answers a Preset change made on the pedal. Without it the pedal may ignore later ones. */
export const ackPresetChange = () => encodeFrame(T.SetPresetSlotsResponse, { status: 1 });

/** Saves the live state to a slot: its own (Save) or another (Copy). */
export const savePreset = (index: number, name: string) =>
  encodeFrame(T.SavePresetRequest, { action: 1, index, name });
export const renamePreset = (index: number, name: string) =>
  encodeFrame(T.RenamePresetRequest, { action: 1, index, name });
export const deletePreset = (index: number) =>
  encodeFrame(T.DeletePresetRequest, { itemKind: 2, index });
export const movePreset = (from: number, to: number) =>
  encodeFrame(T.MovePresetRequest, { action: 4, from, to });

/** Type 26 controls after the five Amp knobs (0–4, in `AMP_KNOBS` order). */
export const CONTROL = { captureVolume: 10, gate: 11 } as const;
/** Type 28 selectors. */
export const SELECTOR = { captureBank: 0, capturePosition: 1, cabSlot: 3, captureSlot: 4 } as const;
/** Type 31 number of the Gate; FX Blocks are `fxEnableSlot`. */
export const GATE_SWITCH = 9;

const knob = (control: number, value: number) => encodeFrame(T.Value, { control, value, flag: 0 });

export const setAmpKnob = (name: AmpKnob, raw: number) =>
  knob(AMP_KNOBS.indexOf(name), ampRaw(raw));
export const setCaptureVolume = (db: number) => knob(CONTROL.captureVolume, captureDbToRaw(db));
export const setGateReduction = (percent: number, firmware: string) =>
  knob(CONTROL.gate, gatePercentToRaw(percent, firmware));

const bypass = (slot: number, on: boolean) =>
  encodeFrame(T.BypassControl, { event: 1, slot, bypassed: !on });
export const setGateEnabled = (on: boolean) => bypass(GATE_SWITCH, on);
export const setFxEnabled = (block: FxBlock, on: boolean) => bypass(fxEnableSlot(block), on);

const select = (selector: number, value: number) => encodeFrame(T.Selector, { selector, value });
/** Capture Slot 1–25. */
export const selectCaptureSlot = (slot: number) => select(SELECTOR.captureSlot, slot - 1);
export const bypassCapture = () => select(SELECTOR.capturePosition, 0);
/** Cab Slot 1–5, 0 = bypass. */
export const selectCabSlot = (slot: number) => select(SELECTOR.cabSlot, slot);

export const setCabLevel = (db: number) =>
  encodeFrame(T.CabParameter, { level: cabLevelToTravel(db) });
export const setCabHighPass = (hz: number) =>
  encodeFrame(T.CabParameter, { highPass: cabFilterToTravel('highPass', hz) });
export const setCabLowPass = (hz: number) =>
  encodeFrame(T.CabParameter, { lowPass: cabFilterToTravel('lowPass', hz) });

/**
 * Mic and position (1–6) of a factory cab. `libraryIndex` is the cab's index in the
 * factory IR list (from the type-96 record); the pedal ignores the write without it.
 */
export const setCabMic = (cab: {
  libraryIndex: number;
  name: string;
  mic: string;
  position: number;
}) =>
  encodeFrame(T.CabParameter, {
    mic: {
      index: cab.libraryIndex,
      name: cab.name,
      position: clamp(Math.round(cab.position), 1, 6) - 1,
      mic: cab.mic,
    },
  });

/** Reads the cab settings of a Cab Slot (1–5; 6 = a cab straight from the Library). */
export const cabSettingsRequest = (presetIndex: number, cabSlot: number) =>
  encodeFrame(T.CabSettingsRequest, { presetIndex, cabIndex: cabSlot - 1 });

export const setFxModel = (block: FxBlock, modelId: number) =>
  encodeFrame(T.FxModel, { slot: fxSlot(block), model: modelId });
/**
 * `param` is the wire index in `model.params`. `value` is in display units, the
 * option index for a choice; it is clamped and snapped to the parameter's step.
 */
export function setFxParam(block: FxBlock, model: FxModel, param: number, value: number) {
  const target = model.params[param];
  if (!target) throw new CodecError(`${model.name} has no parameter ${param}`);
  return encodeFrame(T.FxParameter, {
    event: 1,
    slot: fxSlot(block),
    param,
    value: paramToTravel(target, value),
  });
}
/** Never send this for an FX Block that is off: it has crashed the pedal. */
export const fxParamReadRequest = (block: FxBlock) =>
  encodeFrame(T.FxParameterReadRequest, { action: 3, slot: fxSlot(block) });

export const libraryRequest = () =>
  encodeFrame(T.RetrieveLibraryContentRequest, {
    factoryCaptures: true,
    factoryIrs: true,
    userCaptures: true,
    userIrs: true,
  });

export type LibraryChoice = {
  source: 'factory' | 'user';
  index: number;
  name: string;
  /** A factory cab's mic and position (1–6). DrD85 stores them in the Cab Slot this way. */
  mic?: { name: string; position: number };
};

function slotLoad(
  slot: number,
  { source, index, name, mic }: LibraryChoice,
): MessageValue<typeof T.SetCaptureSlotContentRequest> {
  const cab = mic && { position: clamp(Math.round(mic.position), 1, 6) - 1, mic: mic.name };
  return { slot: slot - 1, [source]: { index, name, ...cab } };
}
/** Fills Capture Slot 1–25 from the Library. */
export const loadCaptureSlot = (slot: number, item: LibraryChoice) =>
  encodeFrame(T.SetCaptureSlotContentRequest, slotLoad(slot, item));
/** Fills Cab Slot 1–5 from the Library. */
export const loadCabSlot = (slot: number, item: LibraryChoice) =>
  encodeFrame(T.SetCabinetSlotContentRequest, slotLoad(slot, item));

/** The reference A4 the Tuner takes, in Hz. */
export const TUNER_REFERENCE = { min: 400, max: 480 } as const;
export const tunerOn = (options: { reference: number; live: boolean; muted: boolean }) =>
  encodeFrame(T.TunerMode, { on: true, ...options });
export const tunerOff = () => encodeFrame(T.TunerMode, { on: false });

/**
 * Tempo before 2.3. Live is heard but not written into the Preset; otherwise it is,
 * which marks Unsaved Changes. `global` (field 4) is unverified before 2.3.
 */
export function setTempo(bpm: number, live: boolean, global = false) {
  const { min, max } = tempoRange('2.2.1');
  return encodeFrame(T.TempoScreen, {
    screenActive: live,
    global,
    tempo: clamp(bpm, min, max),
    externalClock: false,
  });
}

export type Metronome = {
  muted: boolean;
  /** dB, −60 to +9. */
  volume: number;
  timeSignature: number;
  note: number;
  sound: number;
};

/**
 * Tempo and Metronome from 2.3: always the whole message, because left-out fields
 * reset the Metronome. The first one after a close only opens the screen.
 */
export function tempoScreen(bpm: number, global: boolean, metronome: Metronome) {
  const { min, max } = tempoRange('2.3.0');
  return encodeFrame(T.TempoScreen, {
    screenActive: true,
    global,
    tempo: clamp(bpm, min, max),
    externalClock: false,
    volume: clamp(metronome.volume, METRONOME_VOLUME.min, METRONOME_VOLUME.max),
    muted: metronome.muted,
    timeSignature: metronome.timeSignature,
    note: metronome.note,
    sound: metronome.sound,
  });
}
/** Closes the 2.3 tempo screen. */
export const tempoScreenClose = () => encodeFrame(T.TempoScreen, { screenActive: false });
