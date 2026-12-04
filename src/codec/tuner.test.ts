// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { initialState, next, type NanoCortexState } from './index.ts';
import { fromPedal } from './testing.fixtures.ts';

type Input = Parameters<typeof next>[1];
const run = (state: NanoCortexState, ...inputs: Input[]) => inputs.reduce(next, state);
const on = fromPedal(127, { event: 1, on: true, reference: 442 });
const reading = fromPedal(128, { event: 1, note: 'E', cents: -7.5, valid: true });

describe('Tuner', () => {
  it('starts closed at A4 = 440 Hz, unmuted', () => {
    expect(initialState().tuner).toEqual({
      on: false,
      reference: 440,
      muted: false,
      reading: null,
    });
  });

  it('follows the Tuner and its readings', () => {
    expect(run(initialState(), on, reading).tuner).toEqual({
      on: true,
      reference: 442,
      muted: false,
      reading: { note: 'E', cents: -7.5, centered: false },
    });
  });

  it('reads left-out zero cents as in tune, and no note as no reading', () => {
    const state = run(initialState(), on, fromPedal(128, { note: 'A', centered: true }));
    expect(state.tuner.reading).toEqual({ note: 'A', cents: 0, centered: true });
    expect(run(state, fromPedal(128, {})).tuner.reading).toBeNull();
  });

  it('drops the reading when the Tuner goes off, and ignores late ones', () => {
    // A left-out `on` is off.
    const off = run(initialState(), on, reading, fromPedal(127, { event: 1 }));
    expect(off.tuner).toMatchObject({ on: false, reference: 442, reading: null });
    expect(run(off, reading).tuner.reading).toBeNull();
  });

  it('takes the reference and mute from a state dump', () => {
    const state = run(initialState(), fromPedal(2, { tunerReference: 432, tunerMuted: true }));
    expect(state.tuner).toMatchObject({ reference: 432, muted: true });
  });
});
