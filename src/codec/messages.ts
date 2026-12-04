/**
 * The messages v1 uses, in both directions. One schema per message type covers what
 * the editor writes and what the pedal sends; `commands.ts` sets the fields each
 * write needs.
 *
 * Fields ported from DrD85/nano-cortex-editor (MIT, Dominik Schmidt) and the AJs
 * Creations editors, protocol notes and traces (MIT, AJs Creations).
 */
import { CodecError } from './errors.ts';
import { buildFrame, parseFrame, splitMessage, type Message, type SplitOptions } from './frame.ts';
import { MessageType as T } from './messageTypes.ts';
import {
  bool,
  bytes,
  decodeValue,
  encodeValue,
  float,
  int32,
  nested,
  packedFloats,
  repeated,
  string,
  uint,
  type Value,
} from './schema.ts';

// Records inside the state dump and the Library.
const captureRecord = {
  hash: string(1),
  name: string(2),
  cloudId: string(3),
  author: nested(4, { id: string(1), name: string(2) }),
  description: string(5),
  deviceType: string(6),
  tags: repeated(string(7)),
  gainType: uint(8),
  instrument: string(10),
  version: string(12),
  corrupted: uint(13),
};
const presetRecord = {
  name: string(1),
  author: bytes(4),
  captureName: string(7),
  captureHash: string(8),
  irShortName: string(9),
  irFullName: string(10),
};
const irRecord = { shortName: string(1), fullName: string(3) };

/** A Library item named in a slot load; `position` (0-based) and `mic` are for factory cabs. */
const libraryItem = { index: uint(1), name: string(2), position: uint(3), mic: string(4) };

const slotLoad = { slot: uint(3), factory: nested(4, libraryItem), user: nested(5, libraryItem) };
const slotLoadReply = { action: uint(1), status: uint(3), message: string(4) };

/**
 * The state dump (type 2). The reply to the metadata request also fills the
 * `captures`, `presets` and `irs` lists. Footswitch fields hold 0-based Preset indices.
 */
const state = {
  action: uint(1),
  gain: uint(3),
  level: uint(4),
  bass: uint(5),
  mid: uint(6),
  treble: uint(7),
  /** 1–5; with the position it names the Capture Slot. */
  captureBank: uint(9),
  capturePosition: uint(11),
  cabSlot: uint(12),
  presetIndex: uint(13),
  footswitchA1: uint(14),
  footswitchB1: uint(15),
  captures: repeated(nested(17, captureRecord)),
  presets: repeated(nested(18, presetRecord)),
  irs: repeated(nested(19, irRecord)),
  captureMode: uint(23),
  firmware: string(24),
  deviceId: string(25),
  /** One byte per FX Block, Pre FX 1 first; 0 = on. */
  fxBypass: bytes(31),
  capture: nested(32, { enabled: uint(1), name: string(2), id: string(3) }),
  ir: nested(33, { enabled: uint(1), shortName: string(2), fullName: string(3) }),
  captureDetails: bytes(34),
  irDetails: bytes(35),
  setting37: uint(37),
  footswitchA2: uint(38),
  footswitchB2: uint(39),
  currentFootswitch: uint(40),
  /** Whether the Loaded Preset has Unsaved Changes. */
  dirty: bool(41),
  captureVolume: uint(44),
  tunerReference: float(46),
  fxModelPre1: uint(48),
  fxModelPre2: uint(49),
  fxModelPost1: uint(50),
  fxModelPost2: uint(51),
  fxModelPost3: uint(52),
  gateReduction: float(53),
  /** Present when the Gate is off. */
  gateBypassed: uint(54),
  tempoIsGlobal: bool(55),
  tempo: float(56),
  tempoScreenActive: bool(60),
  externalMidiClock: bool(61),
  tunerMuted: bool(63),
};

export const SCHEMAS = {
  [T.StateRequest]: {
    action: uint(1),
    omitPresets: uint(3),
    omitCaptures: uint(4),
    omitIrs: uint(5),
  },
  [T.StateResponse]: state,
  [T.SavePresetRequest]: { action: uint(1), index: uint(3), name: string(5) },
  [T.SavePresetResponse]: { action: uint(1), index: uint(3), status: uint(4) },
  /** `control`: 0 gain, 1 level, 2 bass, 3 mid, 4 treble, 10 Capture Volume, 11 gate. */
  [T.Value]: {
    event: uint(1),
    control: uint(3),
    value: uint(4),
    flag: uint(5),
    report: uint(6),
  },
  [T.Selector]: { event: uint(1), selector: uint(3), value: uint(4) },
  [T.SetPresetSlotsRequest]: {
    event: uint(1),
    context: uint(3),
    presetIndex: int32(4),
    footswitchA1: int32(5),
    footswitchB1: int32(6),
    footswitchA2: int32(7),
    footswitchB2: int32(8),
    currentSlot: uint(9),
    /** Seen once in place of `currentSlot`; meaning unknown. */
    field10: uint(10),
  },
  [T.SetPresetSlotsResponse]: { event: uint(1), status: uint(4) },
  /** `slot`: 4–8 = Pre FX 1 … Post FX 3, 9 = Gate. A bare `{event}` means "something changed". */
  [T.BypassControl]: { event: uint(1), slot: uint(3), bypassed: bool(4) },
  [T.DeviceInfoRequest]: { action: uint(1), unixTime: uint(3) },
  [T.DeviceInfoResponse]: {
    action: uint(1),
    status: uint(3),
    field4: string(4),
    firmware: string(5),
    serial: string(6),
    nonce: string(7),
  },
  [T.DeletePresetRequest]: { itemKind: uint(1), index: uint(3) },
  [T.DeletePresetResponse]: { action: uint(1), index: uint(3), status: uint(4) },
  [T.RetrieveLibraryContentRequest]: {
    factoryCaptures: bool(3),
    factoryIrs: bool(4),
    userCaptures: bool(5),
    userIrs: bool(6),
  },
  /** Items are addressed by their position in these lists. */
  [T.RetrieveLibraryContentResponse]: {
    action: uint(1),
    factoryCaptures: repeated(nested(3, captureRecord)),
    factoryIrs: repeated(string(4)),
    userCaptures: repeated(nested(5, captureRecord)),
    userIrs: repeated(string(6)),
  },
  [T.SetCabinetSlotContentRequest]: slotLoad,
  [T.SetCabinetSlotContentResponse]: slotLoadReply,
  [T.SetCaptureSlotContentRequest]: slotLoad,
  [T.SetCaptureSlotContentResponse]: slotLoadReply,
  [T.KeepAliveRequest]: { action: uint(1) },
  [T.KeepAliveResponse]: {
    action: uint(1),
    status: uint(3),
    build: string(5),
    serial: string(6),
    deviceName: string(7),
  },
  [T.CabParameter]: {
    event: uint(1),
    mic: nested(3, libraryItem),
    level: float(5),
    highPass: float(6),
    lowPass: float(7),
  },
  [T.CabSettingsRequest]: { presetIndex: uint(3), cabIndex: uint(4) },
  [T.CabSettingsResponse]: {
    action: uint(1),
    status: uint(3),
    cab: nested(5, { ...libraryItem, fullName: string(5) }),
    mics: repeated(string(7)),
    params: nested(8, { level: float(1), highPass: float(2), lowPass: float(3) }),
  },
  /** `value` is 0–1 in a write and 0–255 in the pedal's report. */
  [T.FxParameter]: { event: uint(1), slot: uint(3), param: uint(4), value: float(5) },
  [T.RenamePresetRequest]: { action: uint(1), index: uint(3), name: string(4) },
  [T.RenamePresetResponse]: {
    action: uint(1),
    index: uint(3),
    status: uint(4),
    message: string(5),
  },
  [T.PresetDirtyStateChanged]: { event: uint(1), dirty: bool(3) },
  [T.TunerMode]: {
    event: uint(1),
    on: bool(4),
    reference: float(5),
    live: bool(6),
    muted: bool(7),
  },
  [T.TunerMetering]: {
    event: uint(1),
    note: string(4),
    cents: float(5),
    valid: bool(6),
    centered: bool(7),
  },
  [T.FxModel]: { slot: uint(3), model: uint(4) },
  [T.FxParameterReadRequest]: { action: uint(1), slot: uint(3) },
  [T.FxParameterReadResponse]: { action: uint(1), values: packedFloats(4) },
  [T.MovePresetRequest]: { action: uint(1), from: uint(3), to: uint(4) },
  [T.MovePresetResponse]: { action: uint(1), from: uint(3), to: uint(4), status: uint(5) },
  [T.TempoScreen]: {
    event: uint(1),
    screenActive: bool(3),
    global: bool(4),
    tempo: float(5),
    externalClock: bool(6),
    volume: float(7),
    muted: bool(8),
    timeSignature: uint(9),
    note: uint(10),
    sound: uint(11),
  },
};

export type KnownType = keyof typeof SCHEMAS;
export type MessageValue<K extends KnownType> = Value<(typeof SCHEMAS)[K]>;
/** A decoded message of a known type; narrow on `type`. */
export type DecodedMessage = {
  [K in KnownType]: { type: K; value: MessageValue<K> };
}[KnownType];

export const isKnownType = (type: number): type is KnownType => Object.hasOwn(SCHEMAS, type);

export function encodeMessage<K extends KnownType>(type: K, value: MessageValue<K>): Message {
  return { type, body: encodeValue(SCHEMAS[type], value as Value<(typeof SCHEMAS)[K]>) };
}

/** `null` for a type v1 does not use. Throws `CodecError` on a malformed body. */
export function decodeMessage({ type, body }: Message): DecodedMessage | null {
  if (!isKnownType(type)) return null;
  return { type, value: decodeValue(SCHEMAS[type], body) } as DecodedMessage;
}

export function decodeAs<K extends KnownType>(type: K, message: Message): MessageValue<K> {
  if (message.type !== type) throw new CodecError(`Expected type ${type}, got ${message.type}`);
  return decodeValue(SCHEMAS[type], message.body) as MessageValue<K>;
}

export const encodeFrame = <K extends KnownType>(type: K, value: MessageValue<K>) =>
  buildFrame(encodeMessage(type, value));

export const encodePackets = <K extends KnownType>(
  type: K,
  value: MessageValue<K>,
  options?: SplitOptions,
) => splitMessage(encodeMessage(type, value), options);

export const decodeFrame = (frame: Uint8Array) => decodeMessage(parseFrame(frame));
