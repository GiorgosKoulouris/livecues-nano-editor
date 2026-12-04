// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { firmwareSupport, initialState, messageName, next, readSignal } from './index.ts';
import { MessageType as T } from './messageTypes.ts';
import { fromPedal, recorded, unbase64, unhex } from './testing.fixtures.ts';
import { RECORDED_DUMPS, RECORDED_FRAMES } from './recorded.fixtures.ts';

const metadata = recorded(
  RECORDED_DUMPS.metadataDump.type,
  unbase64(RECORDED_DUMPS.metadataDump.base64),
);
const loaded = next(initialState(), metadata);

describe('firmwareSupport', () => {
  it.each(['2.2.1', '2.2.1+06d34443', '2.3.0', '2.3.7+abc'])('supports %s', (version) => {
    expect(firmwareSupport(version)).toBe('supported');
  });
  it.each(['2.2.0', '2.2.2', '2.4.0', '3.3.0', '1.2.1', '', 'nightly'])(
    'calls %j untested',
    (version) => {
      expect(firmwareSupport(version)).toBe('untested');
    },
  );
});

describe('next beyond the Loaded Preset', () => {
  it('reads the lists, Footswitch Slots and identity of the metadata dump', () => {
    expect(loaded.presetNames).toHaveLength(64);
    expect(loaded.captureSlots).toHaveLength(25);
    expect(loaded.cabSlots).toHaveLength(5);
    expect(loaded.footswitches).not.toBeNull();
  });

  it('keeps the lists a dump leaves out, and follows Footswitch reports', () => {
    const state = next(loaded, fromPedal(T.StateResponse, { presetIndex: 13, footswitchA1: 2 }));
    expect(state.presetNames).toBe(loaded.presetNames);
    expect(state.footswitches).toEqual({ a1: 2, b1: 0, a2: 0, b2: 0 });
    const moved = next(
      state,
      fromPedal(T.SetPresetSlotsRequest, {
        presetIndex: -1,
        footswitchA1: -1,
        footswitchB1: 9,
        footswitchA2: -1,
        footswitchB2: -1,
      }),
    );
    expect(moved.footswitches).toEqual({ a1: 2, b1: 9, a2: 0, b2: 0 });
    expect(moved.loadedPreset).not.toBeNull();
  });

  it('reads the Library', () => {
    const state = next(
      loaded,
      fromPedal(T.RetrieveLibraryContentResponse, {
        factoryCaptures: [{ name: 'A' }],
        userIrs: ['B'],
      }),
    );
    expect(state.library).toEqual({
      factoryCaptures: ['A'],
      userCaptures: [],
      factoryCabs: [],
      userIrs: ['B'],
    });
  });

  it('leaves corrupted Library Captures unnamed, each at its position', () => {
    const state = next(
      loaded,
      fromPedal(T.RetrieveLibraryContentResponse, {
        userCaptures: [{ name: 'Broken', corrupted: 1 }, { name: ' Fine ' }],
      }),
    );
    expect(state.library?.userCaptures).toEqual(['', 'Fine']);
  });

  it('reads the cab settings and drops them when the Cab/IR changes', () => {
    const reply = unhex(RECORDED_FRAMES.find((hex) => hex.endsWith(' 60 00 00 00'))!).slice(2);
    const state = next(loaded, { received: reply });
    expect(state.cabSettings?.factory).toMatchObject({ mic: 'Dynamic 57', position: 4 });
    expect(state.cabSettings?.mics.length).toBeGreaterThan(1);
    expect(state.cabSettings?.level).toBeCloseTo(-1.15, 1);
    const changed = next(state, fromPedal(T.Selector, { selector: 3, value: 2 }));
    expect(changed.cabSettings).toBeNull();
  });
});

describe('readSignal', () => {
  const signal = (input: { received: Uint8Array }) => readSignal(input.received);
  it('tells replies, pedal-side changes and write replies apart', () => {
    expect(signal(metadata)).toEqual({ kind: 'reply', to: 'state', presets: true });
    expect(signal(fromPedal(T.SetPresetSlotsRequest, { presetIndex: 3 }))).toEqual({
      kind: 'presetChanged',
      index: 3,
    });
    expect(signal(fromPedal(T.SetPresetSlotsRequest, { presetIndex: -1 })).kind).toBe('other');
    expect(signal(fromPedal(T.BypassControl, { event: 1 })).kind).toBe('stateChanged');
    expect(signal(fromPedal(T.BypassControl, { slot: 4 })).kind).toBe('other');
    expect(signal(recorded(T.Button, new Uint8Array())).kind).toBe('stateChanged');
    expect(signal(recorded(T.Metering, new Uint8Array())).kind).toBe('other');
    expect(signal(fromPedal(T.MovePresetResponse, { status: 1 }))).toEqual({
      kind: 'presetsChanged',
      ok: true,
    });
    expect(signal(fromPedal(T.SetCaptureSlotContentResponse, {}))).toEqual({
      kind: 'slotsChanged',
      ok: false,
    });
    expect(messageName(metadata.received)).toBe('StateResponse');
  });
});
