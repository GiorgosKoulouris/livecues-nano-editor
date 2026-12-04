// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageType as T } from '../codec/messageTypes.ts';
import { Session, TIMING } from './session.ts';
import {
  connected,
  dump,
  FakeTransport,
  lists,
  packets,
  pedalSide,
  wait,
} from './testing.fixtures.ts';
import { TransportError } from './transport.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const ACK = '06 C0 20 01 1E 00 00 00';

describe('connecting', () => {
  it('reads device info, then metadata, FX values, cab settings and the Library', async () => {
    const transport = new FakeTransport();
    const session = new Session(transport);
    const pedal = pedalSide(transport);
    await session.connect();
    expect(transport.takeTypes()).toEqual([T.DeviceInfoRequest]);
    pedal.info();
    await wait();
    expect(transport.takeTypes()).toEqual([T.StateRequest]);
    pedal.send(T.StateResponse, { ...dump(), ...lists() });
    await wait();
    expect(transport.takeTypes()).toEqual([T.FxParameterReadRequest]);
    pedal.values([1, 0.5, 0.5]);
    await wait();
    expect(transport.takeTypes()).toEqual([T.CabSettingsRequest]);
    pedal.send(T.CabSettingsResponse, { action: 6, mics: ['Ribbon 160'] });
    await wait();
    expect(transport.takeTypes()).toEqual([T.RetrieveLibraryContentRequest]);
    pedal.send(T.RetrieveLibraryContentResponse, { userIrs: ['My IR'] });

    const state = session.store.getState();
    expect(state).toMatchObject({
      connection: 'connected',
      firmware: '2.2.1',
      support: 'supported',
      serial: 'SERIAL1',
      footswitches: { a1: 13, b1: 3, a2: 7, b2: 15 },
      cabSettings: { mics: ['Ribbon 160'] },
      library: { userIrs: ['My IR'] },
    });
    expect(state.presetNames).toHaveLength(64);
    expect(state.captureSlots).toHaveLength(25);
    expect(state.cabSlots).toHaveLength(5);
    expect(state.loadedPreset?.fxBlocks.pre1.values).toHaveLength(3);
  });

  it('classifies firmware it does not know as untested', async () => {
    const { state } = await connected({ firmware: '2.4.0' });
    expect(state().support).toBe('untested');
  });

  it('reassembles a streamed reply, waiting as long as packets keep coming', async () => {
    const transport = new FakeTransport();
    const session = new Session(transport);
    await session.connect();
    pedalSide(transport).info();
    await wait();
    const parts = packets(T.StateResponse, { ...dump(), ...lists() }, 100);
    expect(parts.length).toBeGreaterThan(5);
    for (const part of parts) {
      await wait(TIMING.reply - 1);
      transport.emit(part);
    }
    expect(session.store.getState().presetNames).toHaveLength(64);
    const types = session.log.entries().flatMap((e) => (e.dir === 'rx' ? [e.type] : []));
    expect(types.slice(-2)).toEqual(['part', 'StateResponse']);
  });

  it.each([
    [new TransportError('inUse'), 'inUse'],
    [new Error('boom'), 'failed'],
  ])('reports why it could not connect', async (error, kind) => {
    const transport = new FakeTransport();
    transport.failConnect = error;
    const session = new Session(transport);
    await session.connect();
    expect(session.store.getState()).toMatchObject({ connection: 'disconnected', error: kind });
  });

  it('gives up on a pedal that never answers', async () => {
    const transport = new FakeTransport();
    const session = new Session(transport);
    await session.connect();
    await wait(TIMING.reply * 3);
    expect(session.store.getState()).toMatchObject({
      connection: 'disconnected',
      error: 'unresponsive',
    });
    expect(transport.state).toBe('disconnected');
  });

  it('forgets a connect that the user abandoned', async () => {
    for (const failConnect of [null, new Error('late')]) {
      const transport = new FakeTransport();
      transport.failConnect = failConnect;
      const session = new Session(transport);
      const connecting = session.connect();
      void session.connect();
      session.disconnect();
      await connecting;
      expect(session.store.getState()).toMatchObject({ connection: 'disconnected', error: null });
    }
  });
});

describe('writes', () => {
  it('sends only the latest value of each control', async () => {
    const { session, transport } = await connected();
    for (const raw of [10, 20, 30, 40]) session.perform({ type: 'setAmpKnob', knob: 'gain', raw });
    session.perform({ type: 'setAmpKnob', knob: 'bass', raw: 5 });
    session.perform({ type: 'setAmpKnob', knob: 'bass', raw: 6 });
    await wait();
    // The first was already on its way; then the last of each control.
    expect(transport.sent).toEqual([
      '0A C0 18 00 20 0A 28 00 1A 00 00 00',
      '0A C0 18 00 20 28 28 00 1A 00 00 00',
      '0A C0 18 02 20 06 28 00 1A 00 00 00',
    ]);
  });

  it('does not carry a knob value back over a Preset change', async () => {
    const { session, transport } = await connected();
    const gain = (raw: number) => session.perform({ type: 'setAmpKnob', knob: 'gain', raw });
    gain(1);
    gain(2);
    session.perform({ type: 'selectPreset', index: 1 });
    gain(3);
    await wait();
    expect(transport.takeTypes()).toEqual([T.Value, T.Value, T.SetPresetSlotsRequest, T.Value]);
  });

  it('reads the state back once the writes settle, and the values of a changed FX Block', async () => {
    const { session, transport, pedal, state } = await connected();
    session.perform({ type: 'setFxParam', block: 'pre1', model: 27, param: 0, value: 5 });
    await wait(TIMING.readBack);
    expect(transport.takeTypes()).toEqual([T.FxParameter, T.StateRequest]);
    pedal.dump({ dirty: true });
    await wait();
    expect(transport.takeTypes()).toEqual([T.FxParameterReadRequest]);
    pedal.values([0.2, 0.5, 0.5]);
    expect(state().unsavedChanges).toBe(true);
  });

  it('encodes every action', async () => {
    const { session, transport } = await connected();
    const item = { source: 'factory', index: 0, name: 'Item' } as const;
    const actions = [
      { type: 'savePreset', index: 0, name: 'Name' },
      { type: 'renamePreset', index: 0, name: 'Name' },
      { type: 'movePreset', from: 0, to: 1 },
      { type: 'deletePreset', index: 0 },
      { type: 'assignFootswitch', slot: 'a1', index: 0 },
      { type: 'setCaptureVolume', db: 0 },
      { type: 'setGateEnabled', on: true },
      { type: 'setGateReduction', percent: 50 },
      { type: 'selectCaptureSlot', slot: 2 },
      { type: 'bypassCapture' },
      { type: 'selectCabSlot', slot: 2 },
      { type: 'setCabLevel', db: 0 },
      { type: 'setCabHighPass', hz: 100 },
      { type: 'setCabLowPass', hz: 5000 },
      { type: 'setCabMic', slot: 1, index: 1, name: 'Cab', mic: 'Mic', position: 1 },
      { type: 'setFxEnabled', block: 'pre2', on: true },
      { type: 'setFxModel', block: 'pre2', model: 27 },
      { type: 'loadCaptureSlot', slot: 1, item },
      { type: 'loadCabSlot', slot: 1, item },
    ] as const;
    for (const action of actions) {
      expect(session.perform(action), action.type).toBe(true);
      await wait();
    }
    expect(transport.sent).toHaveLength(actions.length);
    expect(() =>
      session.perform({ type: 'setFxParam', block: 'pre1', model: -1, param: 0, value: 0 }),
    ).toThrow();
  });

  it('refuses actions it cannot send', async () => {
    const session = new Session(new FakeTransport());
    expect(session.perform({ type: 'selectPreset', index: 0 })).toBe(false);
    await session.connect();
    expect(session.perform({ type: 'setGateReduction', percent: 1 })).toBe(false);
    // Footswitch Slots not read yet.
    expect(session.perform({ type: 'selectPreset', index: 0 })).toBe(true);
  });

  it('notes a failed write and carries on', async () => {
    const { session, transport } = await connected();
    transport.writes = 'fail';
    session.perform({ type: 'setGateEnabled', on: true });
    await wait();
    transport.writes = 'ok';
    session.perform({ type: 'setGateEnabled', on: false });
    await wait();
    expect(transport.sent).toHaveLength(2);
    expect(session.log.export()).toContain('writeFailed');
  });

  it('keeps the pedal alive', async () => {
    const { transport } = await connected();
    await wait(TIMING.keepAlive);
    expect(transport.sent).toEqual(['06 C0 08 03 5B 00 00 00']);
  });
});

describe('pedal-side changes', () => {
  it('acknowledges a Preset change at once and reads the new state', async () => {
    const { transport, pedal, state } = await connected();
    pedal.send(T.SetPresetSlotsRequest, { event: 1, presetIndex: 3, footswitchA1: 13 });
    expect(transport.sent).toEqual([ACK]);
    expect(state().loadedPreset).toBeNull();
    expect(state().notice).toBeNull();
    transport.sent = [];
    await wait(TIMING.pedalChange);
    expect(transport.takeTypes()).toEqual([T.StateRequest]);
    pedal.dump({ presetIndex: 3 });
    expect(state().loadedPreset?.index).toBe(3);
  });

  it('says that Unsaved Changes were discarded', async () => {
    const { pedal, state, session } = await connected({ dirty: true });
    pedal.send(T.SetPresetSlotsRequest, { event: 1, presetIndex: 3 });
    expect(state().notice).toMatchObject({ kind: 'unsavedDiscarded' });
    expect(session.log.export()).toContain('unsavedDiscarded');
  });

  it('follows knobs and Unsaved Changes without reading', async () => {
    const { session, transport, pedal, state } = await connected();
    const listener = vi.fn();
    const unsubscribe = session.store.subscribe(listener);
    pedal.send(T.Value, { control: 0, value: 200, report: 1 });
    pedal.send(T.PresetDirtyStateChanged, { event: 1, dirty: true });
    await wait(TIMING.readBack);
    expect(state().loadedPreset).toMatchObject({ amp: { gain: 200 } });
    expect(state().unsavedChanges).toBe(true);
    expect(transport.sent).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    pedal.send(T.PresetDirtyStateChanged, { event: 1, dirty: false });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('notes a message it cannot read', async () => {
    const { transport, session } = await connected();
    transport.emit(Uint8Array.of(5, 0xc0, 0xff, 2, 0, 0, 0));
    expect(session.log.export()).toContain('badMessage');
  });

  it('reads the Preset names after a Save, and logs a refusal', async () => {
    const { pedal, transport, session } = await connected();
    pedal.send(T.SavePresetResponse, { action: 6, index: 0, status: 1 });
    await wait();
    expect(transport.takeTypes()).toEqual([T.StateRequest]);
    pedal.dump();
    pedal.send(T.RenamePresetResponse, { action: 6 });
    pedal.send(T.SetCaptureSlotContentResponse, { action: 6 });
    expect(session.log.export()).toContain('rejected');
  });
});

describe('never reading an off FX Block', () => {
  const reads = (transport: FakeTransport) =>
    transport.takeTypes().filter((type) => type === T.FxParameterReadRequest).length;

  it('reads only the FX Blocks that are on', async () => {
    const { pedal, transport } = await connected();
    pedal.dump({ fxBypass: Uint8Array.of(1, 1, 1, 1, 1) });
    await wait(TIMING.readBack);
    expect(reads(transport)).toBe(0);
  });

  it('drops a queued read once the user switches the block off', async () => {
    const { session, transport, pedal } = await connected();
    session.perform({ type: 'setFxParam', block: 'pre1', model: 27, param: 0, value: 5 });
    await wait(TIMING.readBack);
    transport.sent = [];
    // The dump says "on", and answers a request from before the switch.
    session.perform({ type: 'setFxEnabled', block: 'pre1', on: false });
    pedal.dump();
    await wait();
    expect(reads(transport)).toBe(0);
    await wait(TIMING.readBack);
    pedal.dump({ fxBypass: Uint8Array.of(1, 1, 1, 1, 1) });
    await wait(TIMING.readBack);
    expect(reads(transport)).toBe(0);
  });

  it('reads nothing between a pedal-side notice and the dump that answers it', async () => {
    const { pedal, transport } = await connected();
    pedal.send(T.BypassControl, { event: 1 });
    pedal.send(T.FxModel, { slot: 0, model: 7027 });
    await wait();
    expect(reads(transport)).toBe(0);
  });

  it('does not write a read whose block went off while it waited its turn', async () => {
    const { session, transport, pedal } = await connected();
    transport.writes = 'hang';
    session.perform({ type: 'setAmpKnob', knob: 'gain', raw: 1 });
    // Wanted now, but queued behind the write in flight.
    pedal.send(T.FxModel, { slot: 0, model: 7027 });
    pedal.send(T.BypassControl, { event: 1, slot: 4, bypassed: true });
    transport.writes = 'ok';
    transport.release();
    await wait(TIMING.readBack);
    expect(reads(transport)).toBe(0);
  });

  it('gives up a read without an answer and ignores the late one', async () => {
    const { pedal, transport, state } = await connected();
    pedal.send(T.FxModel, { slot: 0, model: 7027 });
    await wait();
    expect(reads(transport)).toBe(1);
    await wait(TIMING.fxReply + TIMING.fxHold);
    pedal.values([0.5, 0.5, 0.5]);
    expect(state().loadedPreset?.fxBlocks.pre1.values).toBeNull();
  });
});

describe('losing the connection', () => {
  it('is reported and leaves nothing stuck', async () => {
    const { session, transport, state } = await connected();
    transport.writes = 'hang';
    session.perform({ type: 'setGateEnabled', on: true });
    session.perform({ type: 'setGateEnabled', on: false });
    transport.drop();
    expect(state()).toMatchObject({
      connection: 'disconnected',
      error: 'disconnected',
      loadedPreset: null,
    });
    transport.writes = 'ok';
    transport.sent = [];
    await session.connect();
    await wait();
    expect(transport.takeTypes()).toEqual([T.DeviceInfoRequest]);
    transport.drop();
    await wait(TIMING.keepAlive * 2);
    expect(transport.sent).toEqual([]);
  });

  it('ends a link on which a write is never confirmed', async () => {
    const { session, transport, state } = await connected();
    transport.writes = 'hang';
    session.perform({ type: 'setGateEnabled', on: true });
    await wait(5000);
    expect(state().error).toBe('unresponsive');
  });

  it('retries, then drops, an unanswered state read without disconnecting', async () => {
    const { pedal, transport, state } = await connected();
    pedal.send(T.BypassControl, { event: 1 });
    await wait(TIMING.pedalChange + TIMING.reply * 3);
    const { StateRequest, CabSettingsRequest } = T;
    expect(transport.takeTypes()).toEqual([
      StateRequest,
      StateRequest,
      StateRequest,
      CabSettingsRequest,
    ]);
    expect(state().connection).toBe('connected');
  });
});

describe('replies that do not fit', () => {
  const fxReads = (transport: FakeTransport) =>
    transport.takeTypes().filter((type) => type === T.FxParameterReadRequest).length;

  it('tries a lost parameter read again, a limited number of times', async () => {
    const { pedal, transport } = await connected();
    pedal.send(T.FxModel, { slot: 0, model: 7027 });
    await wait((TIMING.fxReply + TIMING.fxHold) * 5);
    expect(transport.takeTypes()).toEqual(Array(3).fill(T.FxParameterReadRequest));
  });

  it.each<[string, number, (on: Awaited<ReturnType<typeof connected>>) => void]>([
    [
      'another Preset is loaded',
      3,
      ({ session }) => session.perform({ type: 'selectPreset', index: 3 }),
    ],
    [
      'the same Preset is loaded again',
      13,
      ({ session }) => session.perform({ type: 'selectPreset', index: 13 }),
    ],
    [
      'the pedal changes the Preset',
      3,
      ({ pedal }) => pedal.send(T.SetPresetSlotsRequest, { event: 1, presetIndex: 3 }),
    ],
  ])('tries a parameter read afresh once %s', async (_, presetIndex, load) => {
    const on = await connected();
    const { pedal, transport } = on;
    pedal.send(T.FxModel, { slot: 0, model: 7027 });
    await wait((TIMING.fxReply + TIMING.fxHold) * 5);
    expect(fxReads(transport)).toBe(3);

    load(on);
    await wait(TIMING.readBack);
    pedal.dump({ presetIndex, fxModelPre1: 7027 });
    await wait();
    expect(fxReads(transport)).toBe(1);
    await wait(TIMING.fxReply + TIMING.fxHold);
    expect(fxReads(transport)).toBe(1);
  });

  it('tries afresh when only a dump shows that another Preset came', async () => {
    // Read with Unsaved Changes, so that no stored settings are held.
    const { pedal, transport } = await connected({ dirty: true });
    pedal.send(T.FxModel, { slot: 0, model: 7027 });
    await wait((TIMING.fxReply + TIMING.fxHold) * 5);
    pedal.send(T.BypassControl, { event: 1 });
    await wait(TIMING.pedalChange);
    transport.sent = [];
    pedal.dump({ presetIndex: 3, fxModelPre1: 7027 });
    await wait((TIMING.fxReply + TIMING.fxHold) * 5);
    expect(fxReads(transport)).toBe(3);
  });

  it('does not count a read of the Preset before against the one that came', async () => {
    const { pedal, transport, session } = await connected();
    pedal.send(T.FxModel, { slot: 0, model: 7027 });
    await wait();
    // Still unanswered when the other Preset is chosen.
    session.perform({ type: 'selectPreset', index: 3 });
    await wait(TIMING.readBack);
    await wait(TIMING.fxReply);
    transport.sent = [];
    pedal.dump({ presetIndex: 3, fxModelPre1: 7027 });
    await wait((TIMING.fxReply + TIMING.fxHold) * 5);
    expect(fxReads(transport)).toBe(3);
  });

  it('waits past an unasked dump for the one with the lists', async () => {
    const transport = new FakeTransport();
    const session = new Session(transport);
    await session.connect();
    const pedal = pedalSide(transport);
    pedal.info();
    await wait();
    pedal.dump();
    pedal.dump(lists());
    expect(session.store.getState().presetNames).toHaveLength(64);
  });

  it('drops cab settings that arrive for a Cab/IR no longer there', async () => {
    const { pedal, state } = await connected();
    pedal.send(T.BypassControl, { event: 1 });
    await wait(TIMING.pedalChange);
    pedal.dump({ cabSlot: 1 });
    await wait();
    pedal.values([1, 0.5, 0.5]);
    await wait();
    pedal.send(T.Selector, { selector: 3, value: 0 });
    pedal.send(T.CabSettingsResponse, { action: 6 });
    expect(state().cabSettings).toBeNull();
  });

  it('sends the acknowledgement again when its write fails', async () => {
    const { pedal, transport } = await connected();
    transport.writes = 'fail';
    pedal.send(T.SetPresetSlotsRequest, { event: 1, presetIndex: 3 });
    transport.writes = 'ok';
    await wait();
    expect(transport.sent).toEqual([ACK, ACK]);
  });
});
