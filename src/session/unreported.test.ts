// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectedDemo, wait } from '../demo/testing.fixtures.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const gain = { type: 'setAmpKnob', knob: 'gain', raw: 200 } as const;

describe('an edit the pedal has not reported on yet', () => {
  it('is flagged from the moment it is made until a later state dump', async () => {
    const { session, state } = await connectedDemo();
    expect(state().unreportedEdit).toBe(false);
    session.perform(gain);
    expect(state().unreportedEdit).toBe(true);
    expect(state().loadedPreset?.unsavedChanges).toBe(false);
    await wait(1000);
    expect(state().unreportedEdit).toBe(false);
    expect(state().loadedPreset?.unsavedChanges).toBe(true);
  });

  it('stays flagged through the dump of a read made before it', async () => {
    const { session, device, state } = await connectedDemo();
    device.switchStage('gate', true);
    // The read of that change goes out, and its dump is still on the way.
    await wait(105);
    session.perform(gain);
    await wait(10);
    expect(state().unreportedEdit).toBe(true);
    await wait(1000);
    expect(state().unreportedEdit).toBe(false);
  });

  it('is given up with the Preset', async () => {
    const { session, state } = await connectedDemo();
    session.perform(gain);
    session.perform({ type: 'selectPreset', index: 1 });
    expect(state().unreportedEdit).toBe(false);
  });

  it('counts as discarded when the pedal changes the Preset first', async () => {
    const { session, device, state } = await connectedDemo();
    session.perform(gain);
    device.pressFootswitch('b1');
    await wait(1000);
    expect(state().notice?.kind).toBe('unsavedDiscarded');
    expect(state().unreportedEdit).toBe(false);
  });
});
