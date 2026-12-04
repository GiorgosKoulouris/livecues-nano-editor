// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseFrame } from '../codec/frame.ts';
import { paramToTravel } from '../codec/fx.ts';
import { encodeFrame } from '../codec/messages.ts';
import { fxModelById } from '../codec/index.ts';
import { MessageType as T } from '../codec/messageTypes.ts';
import { connectedDemo, wait } from './testing.fixtures.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('FX Block parameters', () => {
  it('never shows the old value again while an edit is read back', async () => {
    const { session, state } = await connectedDemo();
    const value = () => state().loadedPreset!.fxBlocks.pre1.values![0];
    expect(state().loadedPreset!.fxBlocks.pre1.enabled).toBe(true);
    const model = state().loadedPreset!.fxBlocks.pre1.model;
    const seen: unknown[] = [];
    session.perform({ type: 'setFxParam', block: 'pre1', model, param: 0, value: -20 });
    session.store.subscribe(() => seen.push(value()));
    await wait(2000);
    expect(value()).toBe(-20);
    expect(seen.filter((v) => v !== -20)).toEqual([]);
  });

  it('follows the pedal after an edit made while the read-back was under way', async () => {
    const { device, session, state } = await connectedDemo();
    const value = () => state().loadedPreset!.fxBlocks.pre1.values![0];
    const { model } = state().loadedPreset!.fxBlocks.pre1;
    const write = device.write.bind(device);
    let interrupted = false;
    vi.spyOn(device, 'write').mockImplementation((frame) => {
      if (!interrupted && parseFrame(frame).type === T.FxParameterReadRequest) {
        interrupted = true;
        session.perform({ type: 'setAmpKnob', knob: 'gain', raw: 200 });
      }
      return write(frame);
    });
    session.perform({ type: 'setFxParam', block: 'pre1', model, param: 0, value: -20 });
    await wait(2000);
    expect(interrupted).toBe(true);

    // A knob turned on the pedal, reported without another read.
    const param = fxModelById(model)!.params[0]!;
    const travel = paramToTravel(param, -10) * 255;
    device.onFrame!(encodeFrame(T.FxParameter, { slot: 0, param: 0, value: travel }));
    expect(value()).toBeCloseTo(-10, 0);
  });

  it('reads a Model afresh when it is chosen again before the pedal reported', async () => {
    const { device, session, state } = await connectedDemo();
    const { model } = state().loadedPreset!.fxBlocks.pre1;
    const write = vi.spyOn(device, 'write');
    // There and back, which resets the parameters on the pedal.
    session.perform({ type: 'setFxModel', block: 'pre1', model: 3 });
    session.perform({ type: 'setFxModel', block: 'pre1', model });
    await wait(2000);
    const types = write.mock.calls.map(([frame]) => parseFrame(frame).type);
    expect(types).toContain(T.FxParameterReadRequest);
  });
});
