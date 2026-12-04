/**
 * Logs built from the sequences of AJs-Creations/nano-cortex-editor
 * `docs/TRACE-2026-10-09.md` (MIT, Copyright (c) 2026 AJs Creations): the phone app
 * on NanOS 2.2.1.
 *
 * Frames the trace quotes are copied byte for byte. It publishes no state dumps or
 * Library, so those are made up here with the fields the trace describes. The
 * times are the editor's own pace, not the phone app's, and where the editor reads
 * something the phone app did not, the extra frame is part of the log.
 */
import { MessageType as T } from '../codec/messageTypes.ts';
import { fxModelById, loadCabSlot, messageName, selectCabSlot } from '../codec/index.ts';
import type { KnownType, MessageValue } from '../codec/messages.ts';
import type { Action } from './actions.ts';
import { fromHex, toHex } from './hex.ts';
import type { LogEntry } from './log.ts';
import { dump, lists, packets, type DumpValue } from './testing.fixtures.ts';

const START = 1_791_574_340_000;

type Step = (t: number) => LogEntry[];
const frame =
  (dir: 'tx' | 'rx', hex: string): Step =>
  (t) => [{ t, dir, type: messageName(fromHex(hex).subarray(2)), hex }];
const tx = (hex: string) => frame('tx', hex);
const rx = (hex: string) => frame('rx', hex);
const made = <K extends KnownType>(type: K, value: MessageValue<K>): Step => {
  return (t) => packets(type, value).flatMap((p) => rx(toHex(p))(t));
};
const state = (change: DumpValue) => made(T.StateResponse, dump(change));
const event =
  (name: string, data?: unknown): Step =>
  (t) => [{ t, dir: 'event', name, data }];
const user = (action: Action) => event('action', action);

/** Each step happens the given number of milliseconds after the one before. */
function log(...steps: [number, Step][]): LogEntry[] {
  let t = START;
  return steps.flatMap(([after, step]) => step((t += after)));
}

// As the trace gives the fields of §2.12; it quotes no bytes.
const LOAD_CAB = toHex(loadCabSlot(1, { source: 'factory', index: 0, name: '110 US PRN C10R' }));

// Quoted by the trace.
const FULL_STATE = '06 C0 08 03 01 00 00 00';
const STATE = '0C C0 08 03 18 01 20 01 28 01 01 00 00 00';
const PRESET_LIST = '0C C0 08 03 18 00 20 01 28 01 01 00 00 00';
const DEVICE_INFO = '0C C0 08 03 18 C4 82 A5 D6 06 2E 00 00 00';
const LIBRARY = '0C C0 18 01 20 01 28 01 30 01 4C 00 00 00';
const NOTICE = '06 C0 08 01 1F 00 00 00';
const ACK = '06 C0 20 01 1E 00 00 00';
const SELECTED = '08 C0 08 01 20 01 1E 00 00 00';
const CLEAN = '06 C0 08 01 73 00 00 00';
const FOOTSWITCH_PRESS = '10 C0 08 01 20 0D 28 0D 30 03 38 07 40 0F 1D 00 00 00';
const SELECT_62 =
  '36 C0 18 00 20 3E 28 FF FF FF FF FF FF FF FF FF 01 30 FF FF FF FF FF FF FF FF FF 01 38 FF FF FF FF FF FF FF FF FF 01 40 FF FF FF FF FF FF FF FF FF 01 48 04 1D 00 00 00';
const ASSIGN_A1 =
  '36 C0 18 00 20 FF FF FF FF FF FF FF FF FF 01 28 0E 30 FF FF FF FF FF FF FF FF FF 01 38 FF FF FF FF FF FF FF FF FF 01 40 FF FF FF FF FF FF FF FF FF 01 48 00 1D 00 00 00';

const cabRead = (presetIndex: number) =>
  tx(`08 C0 18 ${toHex(Uint8Array.of(presetIndex))} 20 00 5F 00 00 00`);
const readPre1 = tx('08 C0 08 03 18 00 89 00 00 00');
const pre1Values = rx('14 C0 08 06 22 0C 00 00 00 3F 00 00 00 3F 00 00 00 3F 8A 00 00 00');
const cabReply = made(T.CabSettingsResponse, { action: 6 });

/** §2.1: connect. Then the Preset on Footswitch Slot A1 is loaded, Pre FX 1 on. */
const connect: [number, Step][] = [
  [0, event('connected')],
  [0, tx(DEVICE_INFO)],
  [50, made(T.DeviceInfoResponse, { action: 1, status: 1, firmware: '2.2.1' })],
  [0, tx(FULL_STATE)],
  [400, state(lists())],
  [0, readPre1],
  [50, pre1Values],
  [0, cabRead(13)],
  [50, cabReply],
  [0, tx(LIBRARY)],
  [300, made(T.RetrieveLibraryContentResponse, { action: 6, userIrs: ['My IR'] })],
];

/** §2.3: a footswitch on the pedal loads another Preset. */
export const footswitchChange = log(
  ...connect,
  [1000, rx(FOOTSWITCH_PRESS)],
  [0, tx(ACK)],
  [30, rx(NOTICE)],
  [100, tx(STATE)],
  [100, state({ presetIndex: 13, fxBypass: Uint8Array.of(1, 1, 1, 1, 1) })],
  [0, cabRead(13)],
  [50, cabReply],
);

/** §2.4: the user loads Preset 63. */
export const selectFromEditor = log(
  ...connect,
  [1000, user({ type: 'selectPreset', index: 62 })],
  [0, tx(SELECT_62)],
  [30, rx(NOTICE)],
  [10, rx(SELECTED)],
  [100, tx(STATE)],
  [100, state({ presetIndex: 62, fxBypass: Uint8Array.of(1, 1, 1, 1, 1), capturePosition: 0 })],
  [0, cabRead(62)],
  [50, cabReply],
);

/** §2.5: the live sound is saved into the empty slot 63, which is then loaded. */
export const saveToAnotherSlot = log(
  ...connect,
  [1000, user({ type: 'savePreset', index: 62, name: 'Gaptest A' })],
  [0, tx('13 C0 08 01 18 3E 2A 09 47 61 70 74 65 73 74 20 41 03 00 00 00')],
  [200, rx('0A C0 08 06 18 3E 20 01 04 00 00 00')],
  [0, tx(PRESET_LIST)],
  [10, rx(CLEAN)],
  [300, state({ presets: lists().presets!.with(62, { name: 'Gaptest A' }) })],
  [100, user({ type: 'selectPreset', index: 62 })],
  [0, tx(SELECT_62)],
  [30, rx(NOTICE)],
  [10, rx(SELECTED)],
  [100, tx(STATE)],
  [100, state({ presetIndex: 62, fxBypass: Uint8Array.of(1, 1, 1, 1, 1) })],
  [0, cabRead(62)],
  [50, cabReply],
);

/** §2.12: the Gate is switched on, which marks Unsaved Changes. */
export const gateOn = log(
  ...connect,
  [1000, user({ type: 'setGateEnabled', on: true })],
  [0, tx('0A C0 08 01 18 09 20 00 1F 00 00 00')],
  [50, rx('08 C0 08 01 18 01 73 00 00 00')],
  [250, tx(STATE)],
  [100, state({ dirty: true })],
);

/** §2.12: a factory cab from the Library goes into Cab Slot 1. */
export const libraryCab = log(
  ...connect,
  [
    1000,
    user({
      type: 'loadCabSlot',
      slot: 1,
      item: { source: 'factory', index: 0, name: '110 US PRN C10R' },
    }),
  ],
  [0, tx(LOAD_CAB)],
  [50, rx('08 C0 08 06 18 01 4F 00 00 00')],
  // The editor then selects the slot it filled.
  [0, tx(toHex(selectCabSlot(1)))],
  // The editor reads all the lists, where the phone app reads the Cab Slots only.
  [300, tx(FULL_STATE)],
  [300, state({ ...lists(), ir: { enabled: 1, shortName: '110 US PRN C10R' } })],
  [0, cabRead(13)],
  [50, cabReply],
);

/** Halfway on every knob of Analog Delay, the Model in Post FX 2. */
const delayValues = fxModelById(6010)!.params.map(() => 0.5);

/** §2.12: Post FX 2 is switched on and its parameters are read. */
export const switchOnAndRead = log(
  ...connect,
  [1000, user({ type: 'setFxEnabled', block: 'post2', on: true })],
  [0, tx('0A C0 08 01 18 07 20 00 1F 00 00 00')],
  [30, rx(NOTICE)],
  // The editor reads the state back first, and with it Pre FX 1 stays known.
  [300, tx(STATE)],
  [100, state({ fxBypass: Uint8Array.of(0, 1, 1, 0, 1), dirty: true })],
  [0, tx('08 C0 08 03 18 03 89 00 00 00')],
  [50, made(T.FxParameterReadResponse, { action: 6, values: delayValues })],
  [0, cabRead(13)],
  [50, cabReply],
);

/** §2.10: capture mode on the pedal. The 64 stream is ignored; 27 and 73 mean "read again". */
export const captureMode = log(
  ...connect,
  [1000, rx(NOTICE)],
  [0, rx('06 C0 08 01 1B 00 00 00')],
  [100, tx(STATE)],
  [50, state({})],
  [0, cabRead(13)],
  [50, cabReply],
  [2000, rx('08 C0 08 01 18 01 1B 00 00 00')],
  [20, rx('06 C0 08 01 49 00 00 00')],
  [10, rx('08 C0 08 01 28 01 40 00 00 00')],
  [34, rx('0A C0 08 01 18 01 28 01 40 00 00 00')],
  [60, tx(STATE)],
  [50, state({ captureMode: 1 })],
  [0, cabRead(13)],
  [50, cabReply],
);

/** §2.11: the Preset in slot 15 is put on Footswitch Slot A1. */
export const footswitchAssignment = log(
  ...connect,
  [1000, user({ type: 'assignFootswitch', slot: 'a1', index: 14 })],
  [0, tx(ASSIGN_A1)],
  [10, rx(CLEAN)],
  [20, rx(NOTICE)],
  [10, rx(SELECTED)],
  [100, tx(STATE)],
  [100, state({ footswitchA1: 14 })],
  [0, readPre1],
  [50, pre1Values],
  [0, cabRead(13)],
  [50, cabReply],
);
