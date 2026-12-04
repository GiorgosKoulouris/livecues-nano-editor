/**
 * The read side: frames in, the Loaded Preset out, in the terms of GLOSSARY.md.
 *
 * Live report layouts from the AJs Creations protocol notes §8 and §14, and DrD85
 * v1.19 for the selector reports (both MIT).
 */
import {
  AMP_KNOBS,
  CONTROL,
  GATE_SWITCH,
  SELECTOR,
  type AmpKnob,
  type Footswitches,
} from './commands.ts';
import { CodecError } from './errors.ts';
import { messageFromBytes, parseFrame } from './frame.ts';
import { FX_BLOCKS, fxEnableSlot, fxModelById, fxSlot, travelToParam, type FxBlock } from './fx.ts';
import { MessageType as T } from './messageTypes.ts';
import { decodeAs, decodeMessage, type DecodedMessage, type MessageValue } from './messages.ts';
import {
  cabTravelToFilter,
  cabTravelToLevel,
  captureRawToDb,
  gateRawToPercent,
  gateStateToPercent,
} from './values.ts';

/** A Capture or Cab Slot, one taken straight from the Library, or `null` for bypass. */
export type SlotChoice = number | 'library' | null;

export type FxBlockState = {
  /** The Model's id, see `fxModelById`. A newer firmware may report one we lack. */
  model: number;
  enabled: boolean;
  /**
   * In wire order and display units: the value of a range, the option index of a
   * choice. `null` while the FX Block is off, and until a read of its Model answers.
   */
  values: readonly number[] | null;
};

export type LoadedPreset = {
  /** 0-based. */
  index: number;
  /** `reduction` is in percent; `null` when the pedal reports no percentage. */
  gate: { enabled: boolean; reduction: number | null };
  /** `slot` is 1–25. `name` is `null` when bypassed, or changed since the last dump. */
  capture: { bank: number; slot: SlotChoice; name: string | null; volumeDb: number };
  /** Raw, 0–255. */
  amp: Record<AmpKnob, number>;
  /** `slot` is 1–5. */
  cabIr: { slot: SlotChoice; enabled: boolean; name: string | null };
  fxBlocks: Record<FxBlock, FxBlockState>;
  tempo: { bpm: number; global: boolean };
  unsavedChanges: boolean;
};

/** A parameter read that awaits its response, which names no FX Block. */
type PendingRead = {
  block: FxBlock;
  /** The FX Block changed after the request, so its response is of no use. */
  stale: boolean;
};

/** The Cab/IR settings of the Loaded Preset, which no state dump carries. */
export type CabSettings = {
  /** dB and Hz; `null` when the reply carries no values at all. */
  level: number | null;
  highPass: number | null;
  lowPass: number | null;
  /** A factory cab's; `position` is 1–6. `libraryIndex` addresses it in the Library. */
  factory: { libraryIndex: number; name: string; mic: string; position: number } | null;
  mics: readonly string[];
};

export type CabName = { shortName: string; fullName: string };

/** The Library's items, each at the position that addresses it; empty names are not offered. */
export type Library = {
  factoryCaptures: readonly string[];
  userCaptures: readonly string[];
  factoryCabs: readonly string[];
  userIrs: readonly string[];
};

export type Tuner = {
  on: boolean;
  /** A4 in Hz. */
  reference: number;
  /** The output is muted while tuning. */
  muted: boolean;
  /** `null` while off, and while the pedal names no note. */
  reading: { note: string; cents: number; centered: boolean } | null;
};

/** What the user sets of the Tuner. */
export type TunerSettings = Partial<Pick<Tuner, 'reference' | 'muted'>>;

export type NanoCortexState = {
  tuner: Tuner;
  /** As the last dump said. */
  tempoScreen: { open: boolean; externalClock: boolean };
  firmware: string | null;
  serial: string | null;
  /** The 64 Preset names; this and the two slot lists are `null` until a dump brings them. */
  presetNames: readonly string[] | null;
  /** The names in the 25 Capture Slots. */
  captureSlots: readonly string[] | null;
  /** The names in the 5 Cab Slots. */
  cabSlots: readonly CabName[] | null;
  footswitches: Footswitches | null;
  library: Library | null;
  /** `null` until read, and again once the Preset or its Cab/IR changes. */
  cabSettings: CabSettings | null;
  loadedPreset: LoadedPreset | null;
  /** Oldest first. */
  pendingReads: readonly PendingRead[];
};

export type Input =
  /** A message from the pedal, as `Reassembler` returns it. */
  | { received: Uint8Array }
  /** A frame as a command returns it. */
  | { sent: Uint8Array }
  /** The oldest parameter read got no response in time and will not be waited for. */
  | { readTimedOut: true };

export const initialState = (): NanoCortexState => ({
  tuner: { on: false, reference: 440, muted: false, reading: null },
  tempoScreen: { open: false, externalClock: false },
  firmware: null,
  serial: null,
  presetNames: null,
  captureSlots: null,
  cabSlots: null,
  footswitches: null,
  library: null,
  cabSettings: null,
  loadedPreset: null,
  pendingReads: [],
});

export const SLOTS_PER_BANK = 5;
/** One past the real slots: taken straight from the Library. */
export const LIBRARY_POSITION = SLOTS_PER_BANK + 1;

function captureSlot(bank: number, position: number): SlotChoice {
  if (position === 0) return null;
  if (position === LIBRARY_POSITION) return 'library';
  return (bank - 1) * SLOTS_PER_BANK + position;
}

function cabSlot(slot: number): SlotChoice {
  if (slot === 0) return null;
  return slot === LIBRARY_POSITION ? 'library' : slot;
}

const mapBlocks = (to: (block: FxBlock) => FxBlockState) =>
  Object.fromEntries(FX_BLOCKS.map((b) => [b, to(b)])) as LoadedPreset['fxBlocks'];

/** The pedal leaves zero values out of a dump, so a missing field reads as 0. */
function fromDump(
  dump: MessageValue<typeof T.StateResponse>,
  firmware: string | null,
  before: LoadedPreset | null,
): LoadedPreset {
  const index = dump.presetIndex ?? 0;
  const bank = dump.captureBank ?? 1;
  const slot = captureSlot(bank, dump.capturePosition ?? 0);
  const cab = cabSlot(dump.cabSlot ?? 0);
  const models = [
    dump.fxModelPre1,
    dump.fxModelPre2,
    dump.fxModelPost1,
    dump.fxModelPost2,
    dump.fxModelPost3,
  ];
  return {
    index,
    gate: {
      enabled: dump.gateBypassed === undefined,
      reduction: gateStateToPercent(dump.gateReduction, firmware ?? ''),
    },
    capture: {
      bank,
      slot,
      name: slot === null ? null : dump.capture?.name || null,
      volumeDb: captureRawToDb(dump.captureVolume ?? 0),
    },
    amp: {
      gain: dump.gain ?? 0,
      level: dump.level ?? 0,
      bass: dump.bass ?? 0,
      mid: dump.mid ?? 0,
      treble: dump.treble ?? 0,
    },
    cabIr: {
      slot: cab,
      enabled: dump.ir?.enabled === 1,
      name: cab === null ? null : dump.ir?.shortName || null,
    },
    fxBlocks: mapBlocks((block) => {
      const at = fxSlot(block);
      const model = models[at] ?? 0;
      // Without its byte an FX Block counts as off: reading an off FX Block is unsafe.
      const enabled = dump.fxBypass?.[at] === 0;
      const old = before?.index === index ? before.fxBlocks[block] : undefined;
      const values = enabled && old?.model === model ? old.values : null;
      return { model, enabled, values };
    }),
    tempo: { bpm: dump.tempo ?? 0, global: dump.tempoIsGlobal ?? false },
    unsavedChanges: dump.dirty ?? false,
  };
}

/** Marks the queued reads of these FX Blocks as of no use. */
const staleReads = (reads: readonly PendingRead[], blocks: readonly FxBlock[]) =>
  reads.map((read) => (blocks.includes(read.block) ? { ...read, stale: true } : read));

/** The FX Blocks that were switched off or given another Model. */
const changedBlocks = (before: LoadedPreset, after: LoadedPreset) =>
  FX_BLOCKS.filter((block) => {
    const [old, now] = [before.fxBlocks[block], after.fxBlocks[block]];
    return before.index !== after.index || old.model !== now.model || (old.enabled && !now.enabled);
  });

function withBlock(preset: LoadedPreset, block: FxBlock, change: Partial<FxBlockState>) {
  const fxBlocks = { ...preset.fxBlocks, [block]: { ...preset.fxBlocks[block], ...change } };
  return { ...preset, fxBlocks };
}

/** A knob the pedal reports: type 26 with `report` set. */
function afterKnob(
  preset: LoadedPreset,
  { control = 0, value = 0 }: MessageValue<typeof T.Value>,
  firmware: string | null,
): LoadedPreset {
  const knob = AMP_KNOBS[control];
  if (knob) return { ...preset, amp: { ...preset.amp, [knob]: value } };
  if (control === CONTROL.captureVolume) {
    return { ...preset, capture: { ...preset.capture, volumeDb: captureRawToDb(value) } };
  }
  if (control === CONTROL.gate) {
    const reduction = gateRawToPercent(value, firmware ?? '');
    return { ...preset, gate: { ...preset.gate, reduction } };
  }
  return preset;
}

function afterSelector(
  preset: LoadedPreset,
  { selector = 0, value = 0 }: MessageValue<typeof T.Selector>,
): LoadedPreset {
  const { capture } = preset;
  if (selector === SELECTOR.captureBank) {
    // A bank change keeps the position.
    const slot =
      typeof capture.slot === 'number'
        ? captureSlot(value, ((capture.slot - 1) % SLOTS_PER_BANK) + 1)
        : capture.slot;
    const name = slot === capture.slot ? capture.name : null;
    return { ...preset, capture: { ...capture, bank: value, slot, name } };
  }
  if (selector === SELECTOR.capturePosition) {
    const slot = captureSlot(capture.bank, value);
    return { ...preset, capture: { ...capture, slot, name: null } };
  }
  if (selector === SELECTOR.cabSlot) {
    return { ...preset, cabIr: { slot: cabSlot(value), enabled: value !== 0, name: null } };
  }
  return preset;
}

function afterReport(
  preset: LoadedPreset,
  message: DecodedMessage,
  firmware: string | null,
): LoadedPreset {
  switch (message.type) {
    case T.Value:
      return message.value.report ? afterKnob(preset, message.value, firmware) : preset;
    case T.Selector:
      return afterSelector(preset, message.value);
    case T.BypassControl: {
      // Without a slot it only says that something changed.
      const { slot, bypassed } = message.value;
      if (slot === GATE_SWITCH) {
        return { ...preset, gate: { ...preset.gate, enabled: !bypassed } };
      }
      const block = FX_BLOCKS.find((b) => fxEnableSlot(b) === slot);
      if (!block) return preset;
      const values = bypassed ? null : preset.fxBlocks[block].values;
      return withBlock(preset, block, { enabled: !bypassed, values });
    }
    case T.FxModel: {
      const block = FX_BLOCKS[message.value.slot ?? 0];
      const model = message.value.model ?? 0;
      if (!block || preset.fxBlocks[block].model === model) return preset;
      return withBlock(preset, block, { model, values: null });
    }
    case T.FxParameter: {
      const { slot = 0, param = 0, value = 0 } = message.value;
      const block = FX_BLOCKS[slot];
      if (!block) return preset;
      const { model, values } = preset.fxBlocks[block];
      const scale = fxModelById(model)?.params[param];
      if (!values || !scale) return preset;
      return withBlock(preset, block, {
        values: values.with(param, travelToParam(scale, value / 255)),
      });
    }
    case T.PresetDirtyStateChanged:
      return { ...preset, unsavedChanges: message.value.dirty ?? false };
    case T.TempoScreen: {
      const { event, tempo, global = false } = message.value;
      if (!event) return preset;
      return { ...preset, tempo: { bpm: tempo ?? preset.tempo.bpm, global } };
    }
    default:
      return preset;
  }
}

function afterReadResponse(state: NanoCortexState, travels: readonly number[]): NanoCortexState {
  const [read, ...pendingReads] = state.pendingReads;
  if (!read) return state;
  const answered = { ...state, pendingReads };
  const preset = state.loadedPreset;
  if (!preset || read.stale) return answered;
  const { model, enabled } = preset.fxBlocks[read.block];
  const params = fxModelById(model)?.params;
  // Another count is the late answer for another Model.
  if (!enabled || params?.length !== travels.length) return answered;
  const values = params.map((param, i) => travelToParam(param, travels[i]!));
  return { ...answered, loadedPreset: withBlock(preset, read.block, { values }) };
}

function afterSent(state: NanoCortexState, frame: Uint8Array): NanoCortexState {
  const message = parseFrame(frame);
  if (message.type !== T.FxParameterReadRequest) return state;
  const block = FX_BLOCKS[decodeAs(message.type, message).slot ?? 0];
  if (!block) throw new CodecError('A parameter read of no FX Block');
  return { ...state, pendingReads: [...state.pendingReads, { block, stale: false }] };
}

/** What a dump says besides the Loaded Preset. Lists it was not asked for are left out. */
function listsFrom(dump: MessageValue<typeof T.StateResponse>, before: NanoCortexState) {
  return {
    presetNames: dump.presets?.map((p) => p.name ?? '') ?? before.presetNames,
    captureSlots: dump.captures?.map((c) => c.name ?? '') ?? before.captureSlots,
    cabSlots:
      dump.irs?.map((ir) => ({ shortName: ir.shortName ?? '', fullName: ir.fullName ?? '' })) ??
      before.cabSlots,
    footswitches: {
      a1: dump.footswitchA1 ?? 0,
      b1: dump.footswitchB1 ?? 0,
      a2: dump.footswitchA2 ?? 0,
      b2: dump.footswitchB2 ?? 0,
    },
    serial: before.serial ?? (dump.deviceId || null),
  };
}

/** The Footswitch Slots a type-29 reports: -1 keeps a slot, a left-out one is Preset 0. */
function footswitchesAfter(
  before: Footswitches | null,
  value: MessageValue<typeof T.SetPresetSlotsRequest>,
): Footswitches | null {
  const { footswitchA1: a1, footswitchB1: b1, footswitchA2: a2, footswitchB2: b2 } = value;
  // A report that names none of them says nothing about them; otherwise a left-out one is 0.
  if (!before || [a1, b1, a2, b2].every((v) => v === undefined)) return before;
  const now = (reported: number | undefined, old: number) =>
    reported === undefined ? 0 : reported === -1 ? old : reported;
  return {
    a1: now(value.footswitchA1, before.a1),
    b1: now(value.footswitchB1, before.b1),
    a2: now(value.footswitchA2, before.a2),
    b2: now(value.footswitchB2, before.b2),
  };
}

/** A corrupted Capture is left unnamed, which keeps the others at their positions. */
const libraryName = ({ name, corrupted }: { name?: string; corrupted?: number }) =>
  corrupted ? '' : (name?.trim() ?? '');

function libraryFrom(value: MessageValue<typeof T.RetrieveLibraryContentResponse>): Library {
  return {
    factoryCaptures: value.factoryCaptures?.map(libraryName) ?? [],
    userCaptures: value.userCaptures?.map(libraryName) ?? [],
    factoryCabs: value.factoryIrs ?? [],
    userIrs: value.userIrs ?? [],
  };
}

function cabSettingsFrom({
  cab,
  mics = [],
  params,
}: MessageValue<typeof T.CabSettingsResponse>): CabSettings {
  // The pedal leaves out a value at travel 0.
  const read = (travel: number | undefined, to: (travel: number) => number) =>
    params ? to(travel ?? 0) : null;
  return {
    level: read(params?.level, cabTravelToLevel),
    highPass: read(params?.highPass, (n) => cabTravelToFilter('highPass', n)),
    lowPass: read(params?.lowPass, (n) => cabTravelToFilter('lowPass', n)),
    factory: cab?.mic
      ? {
          libraryIndex: cab.index ?? 0,
          name: cab.name ?? '',
          mic: cab.mic,
          position: (cab.position ?? 0) + 1,
        }
      : null,
    mics,
  };
}

/** Drops the cab settings once they belong to another Preset or another Cab/IR. */
function withCurrentCab(before: NanoCortexState, after: NanoCortexState): NanoCortexState {
  const [old, now] = [before.loadedPreset, after.loadedPreset];
  const same =
    old?.index === now?.index &&
    old?.cabIr.slot === now?.cabIr.slot &&
    (old?.cabIr.name === now?.cabIr.name || now?.cabIr.name === null);
  return same ? after : { ...after, cabSettings: null };
}

/** The pedal switched its Tuner, or echoes the editor doing so. */
function tunerAfterMode(before: Tuner, value: MessageValue<typeof T.TunerMode>): Tuner {
  // The pedal leaves out what is false, so a missing `on` is off.
  const { on = false, reference = before.reference, muted = before.muted } = value;
  return { on, reference, muted, reading: on ? before.reading : null };
}

/** Zero values are left out. `valid` is not reliable, so only note and cents count (DrD85). */
function readingFrom({
  note,
  cents = 0,
  centered = false,
}: MessageValue<typeof T.TunerMetering>): Tuner['reading'] {
  return note ? { note, cents: Number.isFinite(cents) ? cents : 0, centered } : null;
}

/** While the Tuner is closed, the dumps keep its settings current. */
function tunerAfterDump(before: Tuner, dump: MessageValue<typeof T.StateResponse>): Tuner {
  if (before.on) return before;
  const reference = dump.tunerReference || before.reference;
  const muted = dump.tunerMuted ?? false;
  const same = reference === before.reference && muted === before.muted;
  return same ? before : { ...before, reference, muted };
}

/**
 * The state after one frame. Sent writes do not change the Loaded Preset, which
 * follows only what the pedal reports. Throws `CodecError` on a malformed frame.
 */
export function next(state: NanoCortexState, input: Input): NanoCortexState {
  if ('readTimedOut' in input) return { ...state, pendingReads: state.pendingReads.slice(1) };
  if ('sent' in input) return afterSent(state, input.sent);

  const message = decodeMessage(messageFromBytes(input.received));
  if (!message) return state;
  const after = afterReceived(state, message);
  return after === state ? state : withCurrentCab(state, after);
}

function afterReceived(state: NanoCortexState, message: DecodedMessage): NanoCortexState {
  const before = state.loadedPreset;

  switch (message.type) {
    case T.StateResponse: {
      const firmware = message.value.firmware || state.firmware;
      const loadedPreset = fromDump(message.value, firmware, before);
      const changed = before ? changedBlocks(before, loadedPreset) : [];
      const pendingReads = staleReads(state.pendingReads, changed);
      const tuner = tunerAfterDump(state.tuner, message.value);
      const lists = listsFrom(message.value, state);
      const { tempoScreenActive: open = false, externalMidiClock: externalClock = false } =
        message.value;
      const tempoScreen = { open, externalClock };
      return { ...state, ...lists, tuner, tempoScreen, firmware, loadedPreset, pendingReads };
    }
    case T.TunerMode:
      return { ...state, tuner: tunerAfterMode(state.tuner, message.value) };
    case T.TunerMetering: {
      // One that comes after the Tuner closed is of no use.
      if (!state.tuner.on) return state;
      return { ...state, tuner: { ...state.tuner, reading: readingFrom(message.value) } };
    }
    case T.DeviceInfoResponse: {
      const { firmware, serial } = message.value;
      return { ...state, firmware: firmware || state.firmware, serial: serial || state.serial };
    }
    case T.RetrieveLibraryContentResponse:
      return { ...state, library: libraryFrom(message.value) };
    case T.CabSettingsResponse:
      return { ...state, cabSettings: cabSettingsFrom(message.value) };
    case T.FxParameterReadResponse:
      return afterReadResponse(state, message.value.values ?? []);
    case T.SetPresetSlotsRequest: {
      // -1 changes Footswitch Slots only. Otherwise the pedal loaded a Preset, and
      // which FX Blocks are on is unknown until its dump: reading an off one is unsafe.
      const footswitches = footswitchesAfter(state.footswitches, message.value);
      if (message.value.presetIndex === -1) {
        return footswitches === state.footswitches ? state : { ...state, footswitches };
      }
      const pendingReads = staleReads(state.pendingReads, FX_BLOCKS);
      return { ...state, footswitches, loadedPreset: null, pendingReads };
    }
    default: {
      if (!before) return state;
      const loadedPreset = afterReport(before, message, state.firmware);
      if (loadedPreset === before) return state;
      const changed = changedBlocks(before, loadedPreset);
      return { ...state, loadedPreset, pendingReads: staleReads(state.pendingReads, changed) };
    }
  }
}
