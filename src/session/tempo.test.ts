// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { savePreset, setTempo, tempoScreen, tempoScreenClose } from '../codec/index.ts';
import { messageFromBytes } from '../codec/frame.ts';
import { decodeMessage } from '../codec/messages.ts';
import { MessageType as T } from '../codec/messageTypes.ts';
import { fromHex, toHex } from './hex.ts';
import { DEFAULT_METRONOME, METRONOME_KEY } from './metronome.ts';
import { TIMING } from './session.ts';
import { TEMPO_TIMING } from './tempo.ts';
import { connected, wait, type FakeTransport } from './testing.fixtures.ts';

const stored = new Map<string, string>();
beforeEach(() => {
  stored.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const V23 = { firmware: '2.3.0', tempo: 120 };
const frame = (bpm: number, global = false, change = {}) =>
  toHex(tempoScreen(bpm, global, { ...DEFAULT_METRONOME, ...change }));
const close = toHex(tempoScreenClose());

/** The tempo frames sent, as their values. */
const tempoValues = (transport: FakeTransport) =>
  transport.sent.flatMap((hex) => {
    const message = decodeMessage(messageFromBytes(fromHex(hex).subarray(2)));
    return message?.type === T.TempoScreen ? [message.value] : [];
  });
const isRead = (hex: string) => hex.endsWith('01 00 00 00');
const writes = (transport: FakeTransport) => transport.sent.filter((hex) => !isRead(hex));

describe('Tempo from 2.3', () => {
  it('opens, writes at least 120 ms apart, closes once settled and reads the state', async () => {
    const { session, transport, pedal, state } = await connected(V23);
    session.setTempo(121, 'step');
    expect(state().tempo).toMatchObject({ bpm: 121 });
    expect(state().unsavedChanges).toBe(true);
    await wait();
    // The open carries the pedal's tempo.
    expect(writes(transport)).toEqual([frame(120)]);
    pedal.send(T.TempoScreen, { event: 1, screenActive: true, tempo: 120 });
    await wait();
    expect(writes(transport)).toEqual([frame(120), frame(121)]);
    session.setTempo(122, 'step');
    session.setTempo(123, 'step');
    await wait(TEMPO_TIMING.gap - 1);
    expect(writes(transport)).toHaveLength(2);
    await wait(1);
    expect(writes(transport).at(-1)).toBe(frame(123));
    await wait(TEMPO_TIMING.step - TEMPO_TIMING.gap - 1);
    expect(writes(transport)).not.toContain(close);
    await wait(1);
    expect(writes(transport).at(-1)).toBe(close);
    transport.sent = [];
    await wait(TIMING.readBack);
    expect(transport.takeTypes()).toEqual([T.StateRequest]);
    pedal.dump({ ...V23, tempo: 123, dirty: true });
    await wait();
    expect(state().tempo).toMatchObject({ bpm: 123 });
  });

  it('writes anyway without an answer, and at once after Enter', async () => {
    const { session, transport } = await connected(V23);
    session.setTempo(93, 'enter');
    await wait(TEMPO_TIMING.openWait);
    expect(writes(transport)).toEqual([frame(120), frame(93), close]);
  });

  it.each([
    ['tap', TEMPO_TIMING.tap],
    ['step', TEMPO_TIMING.step],
  ] as const)('lets a %s settle for its time', async (how, ms) => {
    const { session, transport } = await connected(V23);
    session.setTempo(100, how);
    await wait(ms - 1);
    expect(writes(transport)).not.toContain(close);
    await wait(1);
    expect(writes(transport).at(-1)).toBe(close);
  });

  it('never omits the Metronome fields from a write, whatever changes', async () => {
    const { session, transport, state } = await connected(V23);
    session.setMetronome({ muted: false, volume: -6, timeSignature: 1, note: 1, sound: 1 });
    await wait(TEMPO_TIMING.metronome);
    session.setTempo(130, 'tap');
    await wait(TEMPO_TIMING.tap);
    session.setTempoMode(true);
    await wait(TEMPO_TIMING.openWait);
    session.setTempo(140, 'enter');
    await wait(TEMPO_TIMING.openWait);

    const open = tempoValues(transport).filter((value) => value.screenActive);
    expect(open.length).toBeGreaterThanOrEqual(8);
    for (const value of open) {
      expect(Object.keys(value).sort()).toEqual(
        [
          'externalClock',
          'global',
          'muted',
          'note',
          'screenActive',
          'sound',
          'tempo',
          'timeSignature',
          'volume',
        ].sort(),
      );
      expect(value).toMatchObject({ muted: false, volume: -6, timeSignature: 1 });
    }
    expect(state().metronome.volume).toBe(-6);
    expect(JSON.parse(stored.get(METRONOME_KEY)!)).toMatchObject({ volume: -6, sound: 1 });
  });

  it('starts from the stored Metronome, keeping what is allowed', async () => {
    stored.set(METRONOME_KEY, JSON.stringify({ muted: false, volume: 99, note: 3 }));
    const { state } = await connected(V23);
    expect(state().metronome).toEqual({ ...DEFAULT_METRONOME, muted: false, note: 3 });
  });

  it('keeps within 40 to 240 BPM', async () => {
    const { session, state } = await connected(V23);
    session.setTempo(300, 'enter');
    expect(state().tempo?.bpm).toBe(240);
  });

  it('leaves the Preset clean for the global Tempo', async () => {
    const { session, state } = await connected({ ...V23, tempoIsGlobal: true });
    session.setTempo(100, 'enter');
    expect(state().unsavedChanges).toBe(false);
    await wait(TEMPO_TIMING.openWait);
    expect(state().unsavedChanges).toBe(false);
  });

  it('writes nothing while an external MIDI clock runs', async () => {
    const { session, transport, state } = await connected({ ...V23, externalMidiClock: true });
    session.setTempo(100, 'enter');
    session.setTempoMode(true);
    session.setMetronome({ muted: false });
    await wait(TEMPO_TIMING.tap);
    expect(writes(transport)).toEqual([]);
    expect(state().tempo).toMatchObject({ bpm: 120, externalClock: true });
  });

  it('needs no open when the pedal reports its tempo screen open', async () => {
    const { session, transport } = await connected({ ...V23, tempoScreenActive: true });
    session.setTempo(100, 'enter');
    await wait();
    expect(writes(transport)).toEqual([frame(100), close]);
  });

  it('sends a pending write and closes before a Save', async () => {
    const { session, transport, pedal } = await connected(V23);
    session.setTempo(100, 'step');
    const saved = session.save();
    await wait(TEMPO_TIMING.openWait);
    expect(writes(transport)).toEqual([
      frame(120),
      frame(100),
      close,
      toHex(savePreset(13, 'Preset 14')),
    ]);
    pedal.send(T.SavePresetResponse, { action: 6, index: 13, status: 1 });
    await expect(saved).resolves.toBe(true);
  });

  it('drops a pending write and closes when the Preset changes', async () => {
    const { session, transport } = await connected(V23);
    session.setTempo(100, 'step');
    session.perform({ type: 'selectPreset', index: 2 });
    await wait(TEMPO_TIMING.tap);
    expect(tempoValues(transport).map((v) => v.tempo)).toEqual([120, undefined]);
  });

  it('follows the Tempo tapped on the pedal', async () => {
    const { pedal, state } = await connected(V23);
    pedal.send(T.TempoScreen, { event: 1, screenActive: true, tempo: 96 });
    expect(state().tempo).toMatchObject({ bpm: 96 });
  });

  it('opens again after a close, whatever an older dump says of the screen', async () => {
    const { session, transport, pedal } = await connected(V23);
    session.setTempo(100, 'step');
    await wait(TEMPO_TIMING.openWait);
    // A read asked for while the screen is open, answered after the close.
    pedal.send(T.BypassControl, { event: 1 });
    await wait(TIMING.pedalChange);
    session.setTempo(100, 'enter');
    pedal.dump({ ...V23, tempo: 100, tempoScreenActive: true });
    await wait(TIMING.readBack);
    transport.sent = [];
    session.setTempo(101, 'enter');
    await wait(TEMPO_TIMING.openWait);
    expect(writes(transport)).toEqual([frame(100), frame(101), close]);
  });

  it('writes no more of a change once an external MIDI clock runs', async () => {
    const { session, transport, pedal } = await connected(V23);
    session.setTempo(100, 'tap');
    await wait(TEMPO_TIMING.openWait);
    pedal.send(T.BypassControl, { event: 1 });
    await wait(TIMING.pedalChange);
    transport.sent = [];
    session.setTempo(101, 'tap');
    pedal.dump({ ...V23, externalMidiClock: true });
    await wait(TEMPO_TIMING.tap);
    expect(tempoValues(transport).at(-1)).toEqual({ screenActive: false });
    expect(tempoValues(transport).filter((v) => v.screenActive && v.tempo !== 101)).toEqual([]);
  });

  it('closes at once when the panel does', async () => {
    const { session, transport } = await connected(V23);
    session.setTempo(100, 'tap');
    session.endTempo();
    await wait(TEMPO_TIMING.openWait);
    expect(writes(transport)).toEqual([frame(120), frame(100), close]);
  });
});

describe('Tempo before 2.3', () => {
  it('is heard while it moves, and put into the Preset on release', async () => {
    const { session, transport, state } = await connected({ tempo: 120 });
    session.setTempo(121, 'step');
    await wait();
    session.setTempo(122, 'step');
    await wait();
    session.setTempo(122, 'release');
    await wait();
    expect(writes(transport)).toEqual(
      [setTempo(121, true), setTempo(122, true), setTempo(122, false)].map(toHex),
    );
    expect(state().unsavedChanges).toBe(true);
  });

  it('settles taps, and keeps within 30 to 300 BPM', async () => {
    const { session, transport } = await connected({ tempo: 120 });
    session.setTempo(999, 'tap');
    await wait(TEMPO_TIMING.tap - 1);
    expect(writes(transport)).toEqual([toHex(setTempo(300, true))]);
    await wait(1);
    expect(writes(transport).at(-1)).toBe(toHex(setTempo(300, false)));
  });

  it('has no Metronome', async () => {
    const { session, transport } = await connected({ tempo: 120 });
    expect(session.perform({ type: 'setMetronome', change: { muted: false } })).toBe(false);
    await wait();
    expect(writes(transport)).toEqual([]);
  });
});
