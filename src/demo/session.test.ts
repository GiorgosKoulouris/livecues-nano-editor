// @vitest-environment node
/**
 * The session behaviour of `session/session.test.ts` and `replay.test.ts`, with the
 * Demo Device as the pedal. Those tests script each reply byte by byte, so they are
 * restated here by what the user sees.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FX_BLOCKS } from '../codec/index.ts';
import type { Action } from '../session/actions.ts';
import type { EditorState } from '../session/store.ts';
import { parseLog } from '../session/log.ts';
import * as traces from '../session/replay.fixtures.ts';
import { TIMING } from '../session/session.ts';
import { connectedDemo, wait } from './testing.fixtures.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const settle = () => wait(2000);

describe('connecting', () => {
  it('reads everything the editor shows', async () => {
    const { state, session } = await connectedDemo();
    expect(state()).toMatchObject({
      connection: 'connected',
      error: null,
      firmware: '2.3.0',
      support: 'supported',
      footswitches: { a1: 0, b1: 1, a2: 2, b2: 3 },
    });
    expect(state().serial).toBeTruthy();
    expect(state().presetNames).toHaveLength(64);
    expect(state().captureSlots).toHaveLength(25);
    expect(state().cabSlots).toHaveLength(5);
    expect(state().library?.factoryCabs).toHaveLength(10);
    expect(state().cabSettings?.factory?.mic).toBeTruthy();
    expect(state().loadedPreset?.index).toBe(0);
    for (const block of FX_BLOCKS) {
      const fx = state().loadedPreset!.fxBlocks[block];
      expect(fx.values === null, block).toBe(!fx.enabled);
    }
    const log = session.log.export();
    expect(log).not.toMatch(/badMessage|readTimedOut|writeFailed|rejected/);
  });

  it('streams the long replies in packets', async () => {
    const { session } = await connectedDemo();
    expect(session.log.entries().some((e) => e.dir === 'rx' && e.type === 'part')).toBe(true);
  });

  it('stays connected through keep-alives', async () => {
    const { state, session } = await connectedDemo();
    await wait(TIMING.keepAlive * 3);
    expect(state().connection).toBe('connected');
    expect(session.log.export()).toContain('KeepAliveResponse');
  });

  it('keeps its state across a reconnect, and resets with a new device', async () => {
    const { session, state } = await connectedDemo();
    session.perform({ type: 'setAmpKnob', knob: 'gain', raw: 201 });
    await settle();
    session.disconnect();
    await session.connect();
    await settle();
    expect(state().loadedPreset?.amp.gain).toBe(201);
    expect((await connectedDemo()).state().loadedPreset?.amp.gain).not.toBe(201);
  });
});

describe('writes', () => {
  /** Performs the actions and reads the state afresh from the Demo Device. */
  async function after(...actions: Action[]) {
    const demo = await connectedDemo();
    for (const action of actions) {
      expect(demo.session.perform(action), action.type).toBe(true);
      await settle();
    }
    await demo.reconnect();
    return demo.state();
  }

  it('applies live edits and marks Unsaved Changes', async () => {
    const state = await after(
      { type: 'setAmpKnob', knob: 'treble', raw: 33 },
      { type: 'setCaptureVolume', db: -6 },
      { type: 'setGateEnabled', on: true },
      { type: 'setGateReduction', percent: 40 },
      { type: 'selectCaptureSlot', slot: 12 },
      { type: 'selectCabSlot', slot: 3 },
      { type: 'setCabLevel', db: -4 },
      { type: 'setCabHighPass', hz: 120 },
      { type: 'setCabLowPass', hz: 6000 },
      { type: 'setFxModel', block: 'post3', model: 4003 },
      { type: 'setFxEnabled', block: 'post3', on: true },
      { type: 'setFxParam', block: 'post3', model: 4003, param: 0, value: 3 },
    );
    const preset = state.loadedPreset!;
    expect(state.unsavedChanges).toBe(true);
    expect(preset.amp.treble).toBe(33);
    expect(preset.capture.volumeDb).toBeCloseTo(-6, 0);
    expect(preset.gate).toEqual({ enabled: true, reduction: 40 });
    expect(preset.capture).toMatchObject({ slot: 12, name: state.captureSlots![11] });
    expect(preset.cabIr).toMatchObject({ slot: 3, name: state.cabSlots![2]!.shortName });
    expect(state.cabSettings?.level).toBeCloseTo(-4, 1);
    expect(state.cabSettings?.highPass).toBe(120);
    expect(state.cabSettings?.lowPass).toBe(6000);
    expect(preset.fxBlocks.post3).toMatchObject({ model: 4003, enabled: true });
    expect(preset.fxBlocks.post3.values![0]).toBe(3);
  });

  it('gets only the latest value of a control moved fast', async () => {
    const { session, state, reconnect } = await connectedDemo();
    const before = session.log.entries().length;
    for (const raw of [10, 20, 30, 40]) session.perform({ type: 'setAmpKnob', knob: 'gain', raw });
    await settle();
    const writes = session.log.entries().slice(before);
    // The first was already on its way.
    expect(writes.filter((e) => e.dir === 'tx' && e.type === 'Value')).toHaveLength(2);
    await reconnect();
    expect(state().loadedPreset?.amp.gain).toBe(40);
  });

  it('bypasses the Capture and the Cab/IR', async () => {
    const state = await after({ type: 'bypassCapture' }, { type: 'selectCabSlot', slot: 0 });
    expect(state.loadedPreset?.capture.slot).toBeNull();
    expect(state.loadedPreset?.cabIr.slot).toBeNull();
  });

  /** The mic change for the Cab/IR that is loaded. */
  const micChange = (state: EditorState, mic: string, position: number): Action => {
    const { libraryIndex: index, name } = state.cabSettings!.factory!;
    const slot = state.loadedPreset!.cabIr.slot as number;
    return { type: 'setCabMic', slot, index, name, mic, position };
  };

  it('changes a factory cab’s mic and position, leaving level and filters', async () => {
    const { session, state, reconnect } = await connectedDemo();
    const before = state().cabSettings!;
    session.perform(micChange(state(), 'Condenser 414', 5));
    expect(state().cabSettings?.factory).toMatchObject({ mic: 'Condenser 414', position: 5 });
    expect(state().unsavedChanges).toBe(true);
    await settle();
    await reconnect();
    expect(state().cabSettings).toEqual({
      ...before,
      factory: { ...before.factory!, mic: 'Condenser 414', position: 5 },
    });
    expect(state().unsavedChanges).toBe(true);
  });

  it('selects the Cab Slot again only after the last of several mic changes', async () => {
    const { session, state } = await connectedDemo();
    const before = session.log.entries().length;
    session.perform(micChange(state(), 'Condenser 414', 5));
    session.perform(micChange(state(), 'Dynamic 421', 2));
    await settle();
    const sent = session.log
      .entries()
      .slice(before)
      .flatMap((e) => (e.dir === 'tx' ? [e.type] : []));
    expect(sent.filter((type) => type === 'SetCabinetSlotContentRequest')).toHaveLength(2);
    expect(sent.filter((type) => type === 'Selector')).toHaveLength(1);
    expect(state().cabSettings?.factory).toMatchObject({ mic: 'Dynamic 421', position: 2 });
  });

  it('does not go back to the Cab Slot of a mic change once another is chosen', async () => {
    const { session, state } = await connectedDemo();
    session.perform(micChange(state(), 'Condenser 414', 5));
    session.perform({ type: 'selectCabSlot', slot: 3 });
    await settle();
    expect(state().loadedPreset?.cabIr.slot).toBe(3);
  });

  it('selects the Cab Slot again before a Save that follows a mic change at once', async () => {
    const { session, state } = await connectedDemo();
    session.perform(micChange(state(), 'Condenser 414', 5));
    session.perform({ type: 'savePreset', index: 0, name: state().presetNames![0]! });
    await settle();
    expect(state().unsavedChanges).toBe(false);
    const types = session.log.entries().flatMap((e) => (e.dir === 'tx' ? [e.type] : []));
    expect(types.indexOf('Selector')).toBeLessThan(types.indexOf('SavePresetRequest'));
    expect(types.filter((type) => type === 'Selector')).toHaveLength(1);
  });

  it('hides the cab settings of the Cab Slot left behind', async () => {
    const { session, state } = await connectedDemo();
    session.perform({ type: 'selectCabSlot', slot: 3 });
    expect(state().cabSettings).toBeNull();
    await settle();
    expect(state().cabSettings).not.toBeNull();
  });

  it('fills Capture and Cab Slots from the Library', async () => {
    const { session, state } = await connectedDemo();
    const capture = state().library!.factoryCaptures[3]!;
    const cab = state().library!.factoryCabs[6]!;
    session.perform({
      type: 'loadCaptureSlot',
      slot: 25,
      item: { source: 'factory', index: 3, name: capture },
    });
    session.perform({
      type: 'loadCabSlot',
      slot: 5,
      item: { source: 'factory', index: 6, name: cab, mic: { name: 'Dynamic 421', position: 4 } },
    });
    await settle();
    expect(state().captureSlots![24]).toBe(capture);
    expect(state().cabSlots![4]).toEqual({ shortName: cab, fullName: `${cab}/Dynamic 421/3` });
    // The pedal reports them for the Capture load.
    expect(state().unsavedChanges).toBe(true);
    expect(session.log.export()).not.toContain('rejected');
  });

  describe('after a slot load', () => {
    const item = (list: readonly string[]) =>
      ({ source: 'factory', index: 3, name: list[3]! }) as const;
    const selections = (session: { log: { export(): string } }) =>
      session.log
        .export()
        .split('\n')
        .filter((line) => line.includes('"Selector"')).length;

    it('selects both the Capture Slot and the Cab Slot filled together', async () => {
      const { session, state } = await connectedDemo();
      const { factoryCaptures, factoryCabs } = state().library!;
      session.perform({ type: 'loadCaptureSlot', slot: 25, item: item(factoryCaptures) });
      session.perform({ type: 'loadCabSlot', slot: 5, item: item(factoryCabs) });
      await settle();
      expect(state().loadedPreset).toMatchObject({ capture: { slot: 25 }, cabIr: { slot: 5 } });
    });

    it('leaves a choice made meanwhile', async () => {
      const { session, state } = await connectedDemo();
      const { factoryCaptures } = state().library!;
      session.perform({ type: 'loadCaptureSlot', slot: 25, item: item(factoryCaptures) });
      session.perform({ type: 'selectCaptureSlot', slot: 2 });
      await settle();
      expect(state().loadedPreset?.capture.slot).toBe(2);
    });

    const refused = { source: 'user', index: 0, name: 'Not There' } as const;

    it('selects the slot that was filled, not one refused after it', async () => {
      const { session, state } = await connectedDemo();
      const { factoryCaptures } = state().library!;
      session.perform({ type: 'loadCaptureSlot', slot: 25, item: item(factoryCaptures) });
      session.perform({ type: 'loadCaptureSlot', slot: 24, item: refused });
      await settle();
      expect(state().loadedPreset?.capture.slot).toBe(25);
    });

    it('does not take the answer to a dropped load for a later one', async () => {
      const { session, state } = await connectedDemo();
      const { factoryCaptures } = state().library!;
      session.perform({ type: 'loadCaptureSlot', slot: 25, item: item(factoryCaptures) });
      session.perform({ type: 'selectCaptureSlot', slot: 2 });
      session.perform({ type: 'loadCaptureSlot', slot: 24, item: refused });
      await settle();
      expect(state().loadedPreset?.capture.slot).toBe(2);
    });

    it('selects nothing when the pedal refuses', async () => {
      const { session, state } = await connectedDemo();
      const before = selections(session);
      session.perform({
        type: 'loadCaptureSlot',
        slot: 25,
        item: { source: 'user', index: 0, name: 'Not There' },
      });
      await settle();
      expect(selections(session)).toBe(before);
      expect(state().notice?.kind).toBe('loadFailed');
    });
  });

  it('Saves, and loading the Preset again brings back what was Saved', async () => {
    const { session, state } = await connectedDemo();
    const gain = (raw: number) => session.perform({ type: 'setAmpKnob', knob: 'gain', raw });
    gain(11);
    session.perform({ type: 'savePreset', index: 0, name: state().presetNames![0]! });
    await settle();
    expect(state().unsavedChanges).toBe(false);
    gain(22);
    await settle();
    session.perform({ type: 'selectPreset', index: 0 });
    await settle();
    expect(state().loadedPreset).toMatchObject({ amp: { gain: 11 } });
    expect(state().unsavedChanges).toBe(false);
  });

  it('Copies the live sound, leaving the original slot as stored', async () => {
    const { session, state } = await connectedDemo();
    const stored = state().loadedPreset!.amp.gain;
    session.perform({ type: 'setAmpKnob', knob: 'gain', raw: 99 });
    session.perform({ type: 'savePreset', index: 40, name: 'Copied Here' });
    await settle();
    expect(state().presetNames![40]).toBe('Copied Here');
    session.perform({ type: 'selectPreset', index: 40 });
    await settle();
    expect(state().loadedPreset?.amp.gain).toBe(99);
    session.perform({ type: 'selectPreset', index: 0 });
    await settle();
    expect(state().loadedPreset?.amp.gain).toBe(stored);
  });

  it('Renames', async () => {
    const state = await after({ type: 'renamePreset', index: 5, name: 'Fresh Name' });
    expect(state.presetNames![5]).toBe('Fresh Name');
  });

  it.each([
    ['too short', 'abc'],
    ['only spaces around three', '  abc  '],
    ['longer than 64 bytes', 'é'.repeat(33)],
    ['a duplicate', null],
  ])('refuses a name that is %s, in a Rename and a Save', async (_, name) => {
    const { session, state } = await connectedDemo();
    const names = state().presetNames!;
    const wanted = name ?? names[1]!;
    session.perform({ type: 'renamePreset', index: 0, name: wanted });
    await settle();
    session.perform({ type: 'savePreset', index: 40, name: wanted });
    await settle();
    expect(state().presetNames).toEqual(names);
    expect(session.log.export().match(/"rejected"/g)).toHaveLength(2);
  });

  it('Moves a Preset, shifting those between, and what points at them follows', async () => {
    const { session, state } = await connectedDemo();
    const names = state().presetNames!;
    session.perform({ type: 'movePreset', from: 0, to: 2 });
    await settle();
    expect(state().presetNames!.slice(0, 4)).toEqual([names[1], names[2], names[0], names[3]]);
    expect(state().loadedPreset?.index).toBe(2);
    expect(state().footswitches).toEqual({ a1: 2, b1: 0, a2: 1, b2: 3 });
    session.perform({ type: 'movePreset', from: 2, to: 0 });
    await settle();
    expect(state().presetNames).toEqual(names);
  });

  it('Deletes, leaving the factory default Preset', async () => {
    const { session, state } = await connectedDemo();
    session.perform({ type: 'deletePreset', index: 0 });
    await settle();
    expect(state().presetNames![0]).toBe('');
    expect(state().loadedPreset).toMatchObject({
      index: 0,
      capture: { slot: null },
      cabIr: { slot: null },
    });
    expect(state().unsavedChanges).toBe(false);
  });

  it('assigns a Footswitch Slot, discarding Unsaved Changes', async () => {
    const { session, state } = await connectedDemo();
    const gain = state().loadedPreset!.amp.gain;
    session.perform({ type: 'setAmpKnob', knob: 'gain', raw: 1 });
    await settle();
    session.perform({ type: 'assignFootswitch', slot: 'a2', index: 9 });
    await settle();
    expect(state().footswitches?.a2).toBe(9);
    expect(state().loadedPreset).toMatchObject({ amp: { gain } });
    expect(state().unsavedChanges).toBe(false);
  });

  it('follows the pedal to the assigned Preset when the loaded one is on no Footswitch Slot', async () => {
    const { session, state } = await connectedDemo();
    // Preset 1 is loaded, and leaves A1.
    session.perform({ type: 'assignFootswitch', slot: 'a1', index: 9 });
    await settle();
    expect(state().loadedPreset?.index).toBe(9);
    // On A1 now, it stays.
    session.perform({ type: 'assignFootswitch', slot: 'b2', index: 10 });
    await settle();
    expect(state().loadedPreset?.index).toBe(9);
    expect(state().footswitches).toEqual({ a1: 9, b1: 1, a2: 2, b2: 10 });
  });
});

describe('pedal-side changes', () => {
  it('follows a footswitch Preset change, which the session acknowledges', async () => {
    const { device, state, session } = await connectedDemo();
    session.perform({ type: 'setAmpKnob', knob: 'gain', raw: 1 });
    await settle();
    device.pressFootswitch('b2');
    await settle();
    expect(state().loadedPreset?.index).toBe(3);
    expect(state().notice).toMatchObject({ kind: 'unsavedDiscarded' });
    expect(device.awaitingAck).toBe(false);
  });

  it('follows knobs and switches', async () => {
    const { device, state } = await connectedDemo();
    device.turnKnob(0, 77);
    device.switchStage('gate', true);
    device.switchStage('post1', true);
    await settle();
    expect(state().loadedPreset).toMatchObject({
      amp: { gain: 77 },
      gate: { enabled: true },
      fxBlocks: { post1: { enabled: true } },
    });
    expect(state().unsavedChanges).toBe(true);
    expect(state().loadedPreset?.fxBlocks.post1.values).not.toBeNull();
  });
});

describe('never reading an off FX Block', () => {
  it('never asks for one while Presets and switches change', async () => {
    const { device, session } = await connectedDemo();
    for (let index = 1; index < 12; index++) {
      session.perform({ type: 'selectPreset', index });
      await wait(30);
      session.perform({ type: 'setFxEnabled', block: 'pre1', on: index % 2 === 0 });
      device.switchStage('post2', index % 3 === 0);
      await wait(120);
    }
    await settle();
    expect(session.log.export()).not.toContain('writeFailed');
  });
});

describe('losing the connection', () => {
  it('is reported, and the session can connect again', async () => {
    const { device, session, state, reconnect } = await connectedDemo();
    session.perform({ type: 'setGateEnabled', on: true });
    device.drop();
    expect(state()).toMatchObject({ connection: 'disconnected', error: 'disconnected' });
    await reconnect();
    expect(state().connection).toBe('connected');
  });
});

describe('the user actions of the community traces', () => {
  it.each(Object.entries(traces))('%s: are all answered', async (_, trace) => {
    const { session, state } = await connectedDemo();
    const actions = parseLog(trace.map((e) => JSON.stringify(e)).join('\n')).flatMap((e) =>
      e.dir === 'event' && e.name === 'action' ? [e.data as Action] : [],
    );
    for (const action of actions) {
      expect(session.perform(action)).toBe(true);
      await settle();
    }
    expect(state().connection).toBe('connected');
    expect(session.log.export()).not.toMatch(/badMessage|readTimedOut|writeFailed/);
  });
});
