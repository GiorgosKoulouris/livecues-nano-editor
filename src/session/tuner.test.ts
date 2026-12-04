// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tunerOff, tunerOn } from '../codec/index.ts';
import { MessageType as T } from '../codec/messageTypes.ts';
import { toHex } from './hex.ts';
import { TIMING } from './session.ts';
import { connected, wait } from './testing.fixtures.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const on = (reference = 440, muted = false, live = true) =>
  toHex(tunerOn({ reference, muted, live }));

describe('Tuner', () => {
  it('opens, changes its settings and closes', async () => {
    const { session, transport, state } = await connected();
    session.openTuner();
    expect(state().tuner.on).toBe(true);
    await wait();
    session.setTuner({ reference: 442 });
    await wait();
    session.setTuner({ muted: true });
    await wait();
    session.closeTuner();
    await wait();
    expect(transport.sent).toEqual([on(), on(442), on(442, true), toHex(tunerOff())]);
    expect(state().tuner).toMatchObject({ on: false, reference: 442, muted: true });
    expect(state().unsavedChanges).toBe(false);
  });

  it('is not reopened by the late echo of its own opening', async () => {
    const { session, transport, pedal, state } = await connected();
    session.openTuner();
    session.closeTuner();
    await wait();
    pedal.send(T.TunerMode, { on: true, reference: 440 });
    pedal.send(T.TunerMode, { on: false });
    await wait();
    expect(state().tuner.on).toBe(false);
    expect(transport.sent).toEqual([on(), toHex(tunerOff())]);
  });

  it('follows the Tuner switched on the pedal, asking for readings, and off again', async () => {
    const { transport, pedal, state } = await connected();
    pedal.send(T.TunerMode, { event: 1, on: true, reference: 438 });
    await wait();
    expect(state().tuner).toMatchObject({ on: true, reference: 438 });
    // As DrD85 does: not "live" when the pedal started it.
    expect(transport.sent).toEqual([on(438, false, false)]);
    pedal.send(T.TunerMode, { on: true, reference: 438 });
    pedal.send(T.TunerMetering, { note: 'D', cents: 3 });
    expect(state().tuner.reading).toMatchObject({ note: 'D', cents: 3 });
    pedal.send(T.TunerMode, { event: 1, on: false });
    expect(state().tuner).toMatchObject({ on: false, reading: null });
    expect(transport.sent).toHaveLength(1);
  });

  it('hears the pedal switch it off while an echo is still to come', async () => {
    const { session, transport, pedal, state } = await connected();
    session.openTuner();
    await wait();
    pedal.send(T.TunerMode, { event: 1, on: false });
    expect(state().tuner.on).toBe(false);
    // The echo, late: it must not reopen the Tuner.
    pedal.send(T.TunerMode, { on: true, reference: 440 });
    await wait();
    expect(state().tuner.on).toBe(false);
    expect(transport.sent).toEqual([on()]);
  });

  it('hears the pedal again if an echo never comes', async () => {
    const { session, pedal, state } = await connected();
    session.openTuner();
    await wait(TIMING.reply);
    pedal.send(T.TunerMode, { event: 1, on: false });
    expect(state().tuner.on).toBe(false);
  });
});
