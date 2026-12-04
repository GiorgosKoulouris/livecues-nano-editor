// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseLog } from './log.ts';
import * as traces from './replay.fixtures.ts';
import { replay } from './testing.fixtures.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

async function run(name: keyof typeof traces) {
  const result = await replay(traces[name]);
  expect(result.sent).toEqual(result.expected);
  expect(result.state.connection).toBe('connected');
  return result;
}

describe('replaying the sequences of TRACE-2026-10-09', () => {
  it('follows a footswitch Preset change', async () => {
    const { state } = await run('footswitchChange');
    expect(state.loadedPreset?.index).toBe(13);
    expect(state.footswitches).toEqual({ a1: 13, b1: 3, a2: 7, b2: 15 });
    expect(state.loadedPreset?.fxBlocks.pre1.enabled).toBe(false);
  });

  it('loads a Preset', async () => {
    const { state } = await run('selectFromEditor');
    expect(state.loadedPreset).toMatchObject({ index: 62, capture: { slot: null } });
    expect(state.notice).toBeNull();
  });

  it('saves into another slot and rereads the names', async () => {
    const { state } = await run('saveToAnotherSlot');
    expect(state.presetNames?.[62]).toBe('Gaptest A');
    expect(state.loadedPreset?.index).toBe(62);
    expect(state.loadedPreset?.unsavedChanges).toBe(false);
  });

  it('reads an FX Block once it is on', async () => {
    const { state } = await run('switchOnAndRead');
    expect(state.loadedPreset?.fxBlocks.post2.values).not.toBeNull();
    expect(state.loadedPreset?.fxBlocks.pre1.values).not.toBeNull();
    expect(state.loadedPreset?.unsavedChanges).toBe(true);
  });

  it('rereads the state around capture mode', async () => {
    const { state } = await run('captureMode');
    expect(state.loadedPreset?.index).toBe(13);
  });

  it('assigns a Footswitch Slot', async () => {
    const { state } = await run('footswitchAssignment');
    expect(state.footswitches?.a1).toBe(14);
  });

  it('switches the Gate on', async () => {
    const { state } = await run('gateOn');
    expect(state.loadedPreset).toMatchObject({ gate: { enabled: true }, unsavedChanges: true });
  });

  it('loads a Library cab into a Cab Slot', async () => {
    const { state } = await run('libraryCab');
    expect(state.loadedPreset?.cabIr.name).toBe('110 US PRN C10R');
  });

  it('replays the log a session exports', async () => {
    const first = await run('selectFromEditor');
    const second = await replay(parseLog(first.session.log.export()));
    expect(second.sent).toEqual(first.sent);
    expect(second.state).toEqual(first.state);
  });
});
