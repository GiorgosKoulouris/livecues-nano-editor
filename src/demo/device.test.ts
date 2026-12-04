// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deviceInfoRequest,
  fxParamReadRequest,
  Reassembler,
  setFxEnabled,
  setTempo,
  stateRequest,
  tempoScreen,
  tempoScreenClose,
  tunerOff,
  tunerOn,
  type Metronome,
} from '../codec/index.ts';
import { MessageType as T } from '../codec/messageTypes.ts';
import { messageFromBytes } from '../codec/frame.ts';
import { decodeMessage, type DecodedMessage } from '../codec/messages.ts';
import { TransportError } from '../session/transport.ts';
import { demoOptions } from './options.ts';
import { DemoDevice, type DemoOptions } from './device.ts';
import { wait } from './testing.fixtures.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

async function wire(options?: DemoOptions) {
  const device = new DemoDevice(options);
  const received: DecodedMessage[] = [];
  const reassembler = new Reassembler();
  device.onFrame = (packet) => {
    const message = reassembler.push(packet);
    if (message) received.push(decodeMessage(messageFromBytes(message))!);
  };
  await device.connect();
  const send = async (frame: Uint8Array, ms = 50) => {
    await device.write(frame);
    await wait(ms);
    return received.splice(0);
  };
  const dump = async () => {
    const reply = (await send(stateRequest())).find((m) => m.type === T.StateResponse);
    return reply!.value as Extract<DecodedMessage, { type: typeof T.StateResponse }>['value'];
  };
  return { device, received, send, dump };
}

const metronome: Metronome = { muted: true, volume: 0, timeSignature: 2, note: 0, sound: 0 };

describe('the Demo Device on the wire', () => {
  it('runs firmware 2.3.0 unless told otherwise', async () => {
    for (const [options, firmware] of [
      [undefined, '2.3.0'],
      [{ firmware: '2.2.1' }, '2.2.1'],
    ] as const) {
      const { send } = await wire(options);
      const [info] = await send(deviceInfoRequest(0));
      expect(info).toMatchObject({ type: T.DeviceInfoResponse, value: { firmware } });
    }
  });

  it('treats reading the parameters of an off FX Block as an error', async () => {
    const { device, send, received } = await wire();
    await send(setFxEnabled('pre1', false));
    await expect(device.write(fxParamReadRequest('pre1'))).rejects.toThrow(TransportError);
    await wait(50);
    expect(received).toEqual([]);
  });

  it('refuses writes once disconnected, and says nothing more', async () => {
    const { device, received } = await wire();
    await device.write(tunerOn({ reference: 440, live: true, muted: false }));
    device.disconnect();
    await wait(1000);
    expect(received).toEqual([]);
    await expect(device.write(stateRequest())).rejects.toThrow(TransportError);
  });

  it('sends slowly drifting tuner readings while the Tuner is on', async () => {
    const { send, received } = await wire();
    const replies = await send(tunerOn({ reference: 442, live: true, muted: true }), 5000);
    expect(replies[0]).toMatchObject({ type: T.TunerMode, value: { on: true, reference: 442 } });
    const cents = replies.flatMap((m) => (m.type === T.TunerMetering ? [m.value.cents!] : []));
    expect(cents.length).toBeGreaterThan(20);
    expect(new Set(cents).size).toBeGreaterThan(10);
    cents.slice(1).forEach((c, i) => expect(Math.abs(c - cents[i]!)).toBeLessThan(3));
    expect(cents.every((c) => Math.abs(c) <= 50)).toBe(true);
    await send(tunerOff());
    await wait(1000);
    expect(received).toEqual([]);
  });

  it('echoes the Tuner switched on the pedal', async () => {
    const { device, received } = await wire();
    device.setTuner(true);
    await wait(50);
    expect(received[0]).toMatchObject({ type: T.TunerMode, value: { on: true } });
  });

  it('takes Tempo before 2.3: live is only heard, otherwise it edits the Preset', async () => {
    const { send, dump } = await wire({ firmware: '2.2.1' });
    const before = (await dump()).tempo;
    const [echo] = await send(setTempo(93, true));
    expect(echo).toMatchObject({ type: T.TempoScreen, value: { event: 1, tempo: 93 } });
    expect(await dump()).toMatchObject({ tempo: before });
    expect((await dump()).dirty).toBeUndefined();
    await send(setTempo(93, false));
    expect(await dump()).toMatchObject({ tempo: 93, dirty: true });
    await send(setTempo(150, false, true));
    expect(await dump()).toMatchObject({ tempo: 150, tempoIsGlobal: true });
  });

  it('is clean again once the stored Tempo is written back', async () => {
    const { send, dump } = await wire({ firmware: '2.2.1' });
    const stored = (await dump()).tempo!;
    await send(setTempo(93, false));
    await send(setTempo(stored, false));
    expect((await dump()).dirty).toBeUndefined();
  });

  it('takes Tempo from 2.3: the first frame only opens the screen', async () => {
    const { send, dump } = await wire();
    const before = (await dump()).tempo!;
    const [echo] = await send(tempoScreen(200, false, metronome));
    expect(echo).toMatchObject({ type: T.TempoScreen, value: { tempo: before } });
    expect(await dump()).toMatchObject({ tempo: before, tempoScreenActive: true });
    await send(tempoScreen(200, false, metronome));
    expect(await dump()).toMatchObject({ tempo: 200, dirty: true });
    await send(tempoScreen(150, true, metronome));
    expect(await dump()).toMatchObject({ tempo: 150, tempoIsGlobal: true });
    await send(tempoScreenClose());
    expect((await dump()).tempoScreenActive).toBeUndefined();
  });
});

describe('the dev query parameters', () => {
  it('asks for the Demo Device with ?demo', () => {
    expect(demoOptions('', true)).toBeNull();
    expect(demoOptions('?demo', false)).toEqual({});
  });

  it('switches firmware in dev builds only', () => {
    expect(demoOptions('?demo&fw=2.2.1', true)).toEqual({ firmware: '2.2.1' });
    expect(demoOptions('?demo&fw=2.2.1', false)).toEqual({});
  });
});
