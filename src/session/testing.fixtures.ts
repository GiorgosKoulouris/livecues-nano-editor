/** A fake transport, the pedal's side of the wire, and the replay harness. */
import { vi } from 'vitest';
import { splitMessage } from '../codec/frame.ts';
import { MessageType as T } from '../codec/messageTypes.ts';
import { encodeMessage, type KnownType, type MessageValue } from '../codec/messages.ts';
import type { Action } from './actions.ts';
import { fromHex, toHex } from './hex.ts';
import type { LogEntry } from './log.ts';
import { Session } from './session.ts';
import { TransportError, type DeviceTransport, type TransportState } from './transport.ts';

export class FakeTransport implements DeviceTransport {
  state: TransportState = 'disconnected';
  onFrame: DeviceTransport['onFrame'] = null;
  onDisconnect: DeviceTransport['onDisconnect'] = null;
  sent: string[] = [];
  failConnect: Error | null = null;
  /** How the next writes behave. */
  writes: 'ok' | 'hang' | 'fail' = 'ok';

  async connect(): Promise<void> {
    if (this.failConnect) throw this.failConnect;
    this.state = 'connected';
  }
  disconnect(): void {
    this.state = 'disconnected';
  }
  /** Confirms the write that hangs. */
  release: () => void = () => {};
  write(frame: Uint8Array): Promise<void> {
    this.sent.push(toHex(frame));
    if (this.writes === 'hang') return new Promise((resolve) => (this.release = resolve));
    if (this.writes === 'fail') return Promise.reject(new TransportError('failed'));
    return Promise.resolve();
  }
  emit(packet: Uint8Array): void {
    this.onFrame?.(packet);
  }
  drop(): void {
    this.state = 'disconnected';
    this.onDisconnect?.();
  }
  /** The message types sent since the last call. */
  takeTypes(): number[] {
    return this.sent.splice(0).map((hex) => {
      const bytes = fromHex(hex);
      return new DataView(bytes.buffer).getUint32(bytes.length - 4, true);
    });
  }
}

/** The packets of a message from the pedal. */
export const packets = <K extends KnownType>(type: K, value: MessageValue<K>, chunkSize = 500) =>
  splitMessage(encodeMessage(type, value), { chunkSize });

export type DumpValue = MessageValue<typeof T.StateResponse>;

/** A made-up state dump: Preset 14 with Pre FX 1 on (Green 808) and the rest off. */
export const dump = (change: DumpValue = {}): DumpValue => ({
  action: 6,
  presetIndex: 13,
  captureBank: 1,
  capturePosition: 1,
  cabSlot: 1,
  footswitchA1: 13,
  footswitchB1: 3,
  footswitchA2: 7,
  footswitchB2: 15,
  firmware: '2.2.1',
  fxBypass: Uint8Array.of(0, 1, 1, 1, 1),
  fxModelPre1: 27,
  fxModelPre2: 27,
  fxModelPost1: 7027,
  fxModelPost2: 6010,
  fxModelPost3: 8011,
  capture: { enabled: 1, name: 'Example Amp' },
  ir: { enabled: 1, shortName: 'Example Cab' },
  ...change,
});

export const lists = (): DumpValue => ({
  presets: Array.from({ length: 64 }, (_, i) => ({ name: `Preset ${i + 1}` })),
  captures: Array.from({ length: 25 }, (_, i) => ({ name: `Capture ${i + 1}` })),
  irs: Array.from({ length: 5 }, (_, i) => ({ shortName: `Cab ${i + 1}` })),
});

export function pedalSide(transport: FakeTransport) {
  const send = <K extends KnownType>(type: K, value: MessageValue<K>, chunkSize?: number) =>
    packets(type, value, chunkSize).forEach((packet) => transport.emit(packet));
  return {
    send,
    info: (firmware = '2.2.1') =>
      send(T.DeviceInfoResponse, { action: 1, status: 1, firmware, serial: 'SERIAL1' }),
    dump: (change?: DumpValue) => send(T.StateResponse, dump(change)),
    values: (values: number[]) => send(T.FxParameterReadResponse, { action: 6, values }),
  };
}

/** Lets queued writes and `ms` of timers run. */
export const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

/** A connected session that has read everything. Needs fake timers. */
export async function connected(change: DumpValue = {}) {
  const transport = new FakeTransport();
  const session = new Session(transport);
  const pedal = pedalSide(transport);
  await session.connect();
  await wait();
  pedal.info(change.firmware);
  await wait();
  pedal.dump({ ...lists(), ...change });
  await wait();
  pedal.values([1, 0.5, 0.5]);
  await wait();
  pedal.send(T.CabSettingsResponse, { action: 6 });
  await wait();
  pedal.send(T.RetrieveLibraryContentResponse, { action: 6, userIrs: ['My IR'] });
  await wait();
  transport.sent = [];
  return { transport, session, pedal, state: session.store.getState };
}

/**
 * Feeds a log's received packets through a new session with their timing, on fake
 * timers, and does the user's recorded actions. Compare `sent` with `expected`.
 */
export async function replay(log: readonly LogEntry[]) {
  const transport = new FakeTransport();
  vi.setSystemTime(log[0]!.t);
  const session = new Session(transport);
  for (const entry of log) {
    await wait(Math.max(0, entry.t - Date.now()));
    if (entry.dir === 'rx') transport.emit(fromHex(entry.hex));
    else if (entry.dir === 'event' && entry.name === 'connected') await session.connect();
    else if (entry.dir === 'event' && entry.name === 'disconnect') session.disconnect();
    else if (entry.dir === 'event' && entry.name === 'action') {
      session.perform(entry.data as Action);
    }
    await wait();
  }
  const expected = log.flatMap((entry) => (entry.dir === 'tx' ? [entry.hex] : []));
  return { session, state: session.store.getState(), sent: transport.sent, expected };
}
