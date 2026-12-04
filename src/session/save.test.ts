// @vitest-environment node
/** Save and Rename, which resolve once the pedal answers. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageType as T } from '../codec/messageTypes.ts';
import { connectedDemo, wait } from '../demo/testing.fixtures.ts';
import { TIMING } from './session.ts';
import { connected } from './testing.fixtures.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const gain = { type: 'setAmpKnob', knob: 'gain', raw: 200 } as const;

describe('Save', () => {
  it('Saves the live state to the Loaded Preset and clears Unsaved Changes', async () => {
    const { session, state } = await connectedDemo();
    const names = state().presetNames;
    session.perform(gain);
    const saved = session.save();
    expect(state().unsavedChanges).toBe(true);
    await wait(1000);
    await expect(saved).resolves.toBe(true);
    expect(state().unsavedChanges).toBe(false);
    expect(state().presetNames).toEqual(names);
    session.perform({ type: 'selectPreset', index: 1 });
    await wait(1000);
    session.perform({ type: 'selectPreset', index: 0 });
    await wait(1000);
    expect(state().loadedPreset?.amp.gain).toBe(200);
  });

  it.each([0, 15])('keeps the name of a Rename made %i ms before', async (ms) => {
    const { session, state } = await connectedDemo();
    void session.rename(0, 'Fresh Name');
    await wait(ms);
    const saved = session.save();
    await wait(1000);
    await expect(saved).resolves.toBe(true);
    expect(state().presetNames![0]).toBe('Fresh Name');
  });

  it('gives an unnamed Preset a name the pedal takes', async () => {
    const { session, state } = await connectedDemo();
    session.perform({ type: 'selectPreset', index: 63 });
    await wait(1000);
    const saved = session.save();
    await wait(1000);
    await expect(saved).resolves.toBe(true);
    expect(state().presetNames![63]).toBe('Preset 64');
  });

  it('runs `beforeOverwrite` before the write', async () => {
    const { session } = await connectedDemo();
    const written = () => session.log.export().includes('SavePresetRequest');
    const seen: [number, boolean][] = [];
    session.beforeOverwrite = async (index) => void seen.push([index, written()]);
    const saved = session.save();
    await wait(1000);
    await saved;
    expect(seen).toEqual([[0, false]]);
    expect(written()).toBe(true);
  });

  it('writes nothing when `beforeOverwrite` fails', async () => {
    const { session, state } = await connectedDemo();
    session.beforeOverwrite = () => Promise.reject(new Error('no room'));
    await expect(session.save()).resolves.toBe(false);
    expect(session.log.export()).not.toContain('SavePresetRequest');
    expect(state().notice?.kind).toBe('saveFailed');
  });

  it('writes nothing when the pedal changes the Preset meanwhile', async () => {
    const { session, device } = await connectedDemo();
    session.beforeOverwrite = async () => {
      device.pressFootswitch('b1');
      await new Promise((resolve) => setTimeout(resolve, 100));
    };
    const saved = session.save();
    await wait(1000);
    await expect(saved).resolves.toBe(false);
    expect(session.log.export()).not.toContain('SavePresetRequest');
  });

  it.each([
    ['the pedal refuses it', { action: 6, index: 13, status: 0 }],
    ['the pedal does not answer', null],
  ])('fails, keeping Unsaved Changes, when %s', async (_, reply) => {
    const { session, pedal, state } = await connected({ dirty: true });
    const saved = session.save();
    await wait(0);
    if (reply) pedal.send(T.SavePresetResponse, reply);
    await wait(TIMING.reply);
    await expect(saved).resolves.toBe(false);
    expect(state().unsavedChanges).toBe(true);
    expect(state().notice?.kind).toBe('saveFailed');
  });

  it('fails when the connection ends first', async () => {
    const { session, state } = await connected();
    const saved = session.save();
    await wait(0);
    session.disconnect();
    await expect(saved).resolves.toBe(false);
    expect(state().notice).toBeNull();
  });
});

describe('Rename', () => {
  it('resolves once the pedal takes the name, and the list follows', async () => {
    const { session, state } = await connectedDemo();
    const renamed = session.rename(0, 'Fresh Name');
    await wait(1000);
    await expect(renamed).resolves.toBe(true);
    expect(state().presetNames![0]).toBe('Fresh Name');
  });

  it('resolves `false` for a name the pedal refuses', async () => {
    const { session } = await connectedDemo();
    const renamed = session.rename(0, 'abc');
    await wait(1000);
    await expect(renamed).resolves.toBe(false);
  });
});
