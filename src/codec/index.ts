/**
 * The Nano Cortex protocol codec: pure TypeScript, no browser APIs. Why it is
 * ported rather than invented: ADR 0003.
 *
 * Writes are the commands; reads go through `initialState` and `next`, fed with
 * what `Reassembler` returns and with the frames sent.
 *
 * Ported from DrD85/nano-cortex-editor v1.19 (MIT, Copyright (c) 2026 Dominik
 * Schmidt) and the AJs Creations nano-cortex-editor and nano-cortex-editor-mac
 * projects with their protocol notes and traces (MIT, Copyright (c) 2026 AJs
 * Creations).
 */
export {
  ackPresetChange,
  AMP_KNOBS,
  assignFootswitch,
  bypassCapture,
  cabSettingsRequest,
  deletePreset,
  deviceInfoRequest,
  FOOTSWITCHES,
  fxParamReadRequest,
  keepAlive,
  libraryRequest,
  loadCabSlot,
  loadCaptureSlot,
  metadataRequest,
  movePreset,
  presetListRequest,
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
  setTempo,
  stateRequest,
  tempoScreen,
  tempoScreenClose,
  tunerOff,
  tunerOn,
  TUNER_REFERENCE,
  type AmpKnob,
  type Footswitches,
  type LibraryChoice,
  type Metronome,
} from './commands.ts';
export { CodecError } from './errors.ts';
export {
  CAB_RANGES,
  CAPTURE_DB,
  captureDbToRaw,
  METRONOME_NOTES,
  METRONOME_SOUNDS,
  METRONOME_VOLUME,
  tempoRange,
  TIME_SIGNATURES,
} from './values.ts';
export { firmwareSupport, uses23Encodings, type FirmwareSupport } from './firmware.ts';
export { messageName, readSignal, type Signal } from './signals.ts';
export { Reassembler } from './frame.ts';
export {
  FX_BLOCKS,
  FX_MODELS,
  fxCategoryIn,
  fxModelById,
  fxModelsFor,
  isSwitchParam,
  isParamEnabled,
  knobScaleFor,
  layoutGroups,
  layoutOrder,
  type FxBlock,
  type FxCategory,
  type FxChoice,
  type FxModel,
  type FxParam,
  type FxParamGroup,
  type FxRange,
  type SyncDependency,
} from './fx.ts';
export {
  initialState,
  next,
  SLOTS_PER_BANK,
  type CabName,
  type CabSettings,
  type Library,
  type FxBlockState,
  type Input,
  type LoadedPreset,
  type NanoCortexState,
  type SlotChoice,
  type Tuner,
  type TunerSettings,
} from './state.ts';
