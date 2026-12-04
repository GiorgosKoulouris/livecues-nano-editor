// @vitest-environment node
/** The live Loaded Preset and its Unsaved Changes, as the session publishes them. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectedDemo, wait } from '../demo/testing.fixtures.ts';
import type { Action } from './actions.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const gain = { type: 'setAmpKnob', knob: 'gain', raw: 200 } as const;

describe('an edit', () => {
  it('shows its predicted value and Unsaved Changes at once, until the pedal reports', async () => {
    const { session, state } = await connectedDemo();
    expect(state().unsavedChanges).toBe(false);
    session.perform(gain);
    expect(state().loadedPreset?.amp.gain).toBe(200);
    expect(state().unsavedChanges).toBe(true);
    await wait(1000);
    expect(state().loadedPreset?.amp.gain).toBe(200);
    expect(state().unsavedChanges).toBe(true);
  });

  it('gives way to what the pedal reports', async () => {
    const { session, device, state } = await connectedDemo();
    session.perform(gain);
    await wait(20);
    device.turnKnob(0, 77);
    await wait(1000);
    expect(state().loadedPreset?.amp.gain).toBe(77);
  });

  it('stays through the dump of a read made before it', async () => {
    const { session, device, state } = await connectedDemo();
    device.switchStage('gate', true);
    // The read of that change goes out, and its dump is still on the way.
    await wait(105);
    session.perform(gain);
    await wait(10);
    expect(state().loadedPreset?.amp.gain).toBe(200);
    expect(state().unsavedChanges).toBe(true);
  });

  it.each([
    [{ type: 'setCaptureVolume', db: -6 }, { capture: { volumeDb: -6 } }],
    [{ type: 'setGateEnabled', on: true }, { gate: { enabled: true } }],
    [{ type: 'setGateReduction', percent: 40 }, { gate: { reduction: 40 } }],
    [{ type: 'selectCaptureSlot', slot: 12 }, { capture: { bank: 3, slot: 12 } }],
    [{ type: 'bypassCapture' }, { capture: { slot: null, name: null } }],
    [{ type: 'selectCabSlot', slot: 3 }, { cabIr: { slot: 3, enabled: true } }],
    [{ type: 'selectCabSlot', slot: 0 }, { cabIr: { slot: null, enabled: false, name: null } }],
    [
      { type: 'setFxEnabled', block: 'post1', on: true },
      { fxBlocks: { post1: { enabled: true } } },
    ],
    [
      { type: 'setFxModel', block: 'post3', model: 4003 },
      { fxBlocks: { post3: { model: 4003, values: null } } },
    ],
  ] as [Action, object][])('is predicted: %o', async (action, shown) => {
    const { session, state } = await connectedDemo();
    session.perform(action);
    expect(state().loadedPreset).toMatchObject(shown);
    expect(state().unsavedChanges).toBe(true);
  });

  it('names the Capture and the Cab/IR of the Capture Slot and Cab Slot chosen', async () => {
    const { session, state } = await connectedDemo();
    session.perform({ type: 'selectCaptureSlot', slot: 12 });
    session.perform({ type: 'selectCabSlot', slot: 3 });
    expect(state().loadedPreset?.capture.name).toBe(state().captureSlots![11]);
    expect(state().loadedPreset?.cabIr.name).toBe(state().cabSlots![2]!.shortName);
  });

  it('is predicted for an FX parameter', async () => {
    const { session, state } = await connectedDemo();
    const { model, values } = state().loadedPreset!.fxBlocks.post3;
    session.perform({ type: 'setFxParam', block: 'post3', model, param: 0, value: 0 });
    expect(state().loadedPreset?.fxBlocks.post3.values).toEqual(values!.with(0, 0));
  });
});

describe('giving up Unsaved Changes', () => {
  it('counts none while another Preset loads', async () => {
    const { session, state } = await connectedDemo();
    const stored = state().loadedPreset!.amp.gain;
    session.perform(gain);
    await wait(1000);
    session.perform({ type: 'selectPreset', index: 1 });
    expect(state().loadingPreset).toBe(1);
    expect(state().unsavedChanges).toBe(false);
    await wait(1000);
    expect(state().loadingPreset).toBeNull();
    expect(state().unsavedChanges).toBe(false);
    session.perform({ type: 'selectPreset', index: 0 });
    await wait(1000);
    expect(state().loadedPreset?.amp.gain).toBe(stored);
  });

  it('drops the predictions when the pedal changes the Preset', async () => {
    const { session, device, state } = await connectedDemo();
    session.perform(gain);
    device.pressFootswitch('b1');
    await wait(1000);
    expect(state().loadedPreset?.index).toBe(1);
    expect(state().loadedPreset?.amp.gain).not.toBe(200);
    expect(state().unsavedChanges).toBe(false);
    expect(state().notice?.kind).toBe('unsavedDiscarded');
  });
});

describe('a footswitch pressed just before the user chooses another Preset', () => {
  it('still says that the pedal’s Unsaved Changes were discarded', async () => {
    const { session, device, state } = await connectedDemo();
    session.perform(gain);
    await wait(1000);
    // The pedal's report is still on its way when the user chooses.
    device.pressFootswitch('b1');
    session.perform({ type: 'selectPreset', index: 2 });
    expect(state().unsavedChanges).toBe(false);
    await wait(1000);
    expect(state().notice?.kind).toBe('unsavedDiscarded');
  });
});

describe('the store', () => {
  it('keeps the same Loaded Preset while nothing about it changes', async () => {
    const { session, state } = await connectedDemo();
    const before = state().loadedPreset;
    session.perform({ type: 'renamePreset', index: 5, name: 'Fresh Name' });
    await wait(1000);
    session.perform(gain);
    await wait(1000);
    const after = state().loadedPreset;
    expect(after).not.toBe(before);
    await wait(60_000);
    expect(state().loadedPreset).toBe(after);
  });
});
