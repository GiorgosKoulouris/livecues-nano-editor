// @vitest-environment node
/// <reference types="node" />
/** Snapshots of the stored Preset, taken before it is overwritten. */
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseFrame } from '../codec/frame.ts';
import { FX_BLOCKS } from '../codec/index.ts';
import { MessageType as T } from '../codec/messageTypes.ts';
import { DEMO_DATA } from '../demo/data.ts';
import { connectedDemo, wait } from '../demo/testing.fixtures.ts';
import { applySettings } from './presetSettings.ts';
import {
  addSnapshot,
  checkSnapshot,
  keepSnapshots,
  listSnapshots,
  takeSnapshot,
} from './snapshots.ts';
import { connected, packets } from './testing.fixtures.ts';

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** IndexedDB runs outside the fake timers, so these go on until the work is done. */
async function finished<R>(work: Promise<R>): Promise<R> {
  let done = false;
  void work.finally(() => (done = true));
  while (!done) {
    await new Promise((resolve) => setImmediate(resolve));
    await wait(100);
  }
  await wait(2000);
  return work;
}

const SERIAL = DEMO_DATA.serial;
const gain = (raw: number) => ({ type: 'setAmpKnob', knob: 'gain', raw }) as const;

async function demo(options?: Parameters<typeof connectedDemo>[0]) {
  const editor = await connectedDemo(options);
  const { session } = editor;
  keepSnapshots(session);
  const settle = () => wait(3000);
  const save = async () => {
    expect(await finished(session.save())).toBe(true);
  };
  const edit = async (action: Parameters<typeof session.perform>[0]) => {
    session.perform(action);
    await settle();
  };
  await settle();
  return { ...editor, save, edit, settle };
}

describe('Snapshots', () => {
  it('holds what the slot held before each Save, not what is saved', async () => {
    const { state, save, edit } = await demo();
    const first = state().loadedPreset!.amp.gain;
    await edit(gain(200));
    await save();
    await edit(gain(100));
    await save();

    const snapshots = await listSnapshots(SERIAL);
    expect(snapshots.map((s) => s.settings.amp.gain)).toEqual([200, first]);
    expect(snapshots[1]).toMatchObject({ name: 'Glass Clean', index: 0, firmware: '2.3.0' });
  });

  it('keeps the latest 10: the 11th pushes out the oldest', async () => {
    const { save, edit } = await demo();
    for (let i = 1; i <= 11; i++) {
      await edit(gain(i));
      await save();
    }
    const gains = (await listSnapshots(SERIAL)).map((s) => s.settings.amp.gain);
    // Each holds the gain of the Save before it; the one from before the first is gone.
    expect(gains).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  });

  it('has the FX Block values and cab settings as stored; off blocks Model and off only', async () => {
    const { session, state, save, edit } = await demo();
    const { fxBlocks } = state().loadedPreset!;
    const on = FX_BLOCKS.find((b) => fxBlocks[b].enabled && fxBlocks[b].values?.length)!;
    const off = FX_BLOCKS.find((b) => !fxBlocks[b].enabled)!;
    const values = [...fxBlocks[on].values!];
    const level = state().cabSettings!.level;
    await edit({ type: 'setFxParam', block: on, model: fxBlocks[on].model, param: 0, value: 0 });
    await edit({ type: 'setCabLevel', db: -7 });
    await edit({ type: 'setFxEnabled', block: off, on: true });

    const stored = session.storedSettings(0)!;
    expect(stored.fxBlocks[on]!.values).toEqual(values);
    expect(stored.cabIr.level).toBeCloseTo(level!, 1);
    expect(stored.fxBlocks[off]).toEqual({ model: fxBlocks[off].model, enabled: false });

    await save();
    expect(session.storedSettings(0)!.cabIr.level).toBe(-7);
    expect(session.storedSettings(0)!.fxBlocks[off]!.enabled).toBe(true);
  });

  it('waits for the reads still under way before it takes one', async () => {
    const { session } = await demo();
    const whole = session.storedSettings(0);
    session.perform({ type: 'selectPreset', index: 0 });
    // The dump is in, the cab and FX Block reads are not.
    while (session.storedSettings(0) === null || !session.readingStored) await wait(1);
    expect(await finished(session.save())).toBe(true);
    expect((await listSnapshots(SERIAL))[0]!.settings).toEqual(whole);
  });

  it('starts over when the same Preset is loaded again', async () => {
    const { session, state, edit } = await demo();
    const before = session.storedSettings(0);
    await edit(gain(200));
    await edit({ type: 'selectPreset', index: 0 });
    expect(state().unsavedChanges).toBe(false);
    expect(session.storedSettings(0)).toEqual(before);
  });

  it('follows a Preset change made on the pedal', async () => {
    const { session, device, settle } = await demo();
    device.pressFootswitch('b1');
    await settle();
    expect(session.storedSettings(0)).toBeNull();
    expect(session.storedSettings(1)!.amp).toEqual(session.store.getState().loadedPreset!.amp);
  });

  it('takes none where the pedal had Unsaved Changes at the connection', async () => {
    const { session } = await connected({ dirty: true });
    expect(session.storedSettings(0)).toBeNull();
    expect(checkSnapshot(session, 0)).toEqual({ kind: 'none' });
    await takeSnapshot(session, 0);
    expect(await listSnapshots(session.store.getState().serial!)).toEqual([]);
  });

  it('restores the earlier settings as Unsaved Changes, without a write to a slot', async () => {
    const { session, state, save, edit } = await demo();
    const first = state().loadedPreset!.amp.gain;
    await edit(gain(200));
    await save();
    const [snapshot] = await listSnapshots(SERIAL);

    const applying = applySettings(session, snapshot!.settings, { confirmMic: async () => true });
    await wait(60_000);

    expect((await applying).done).toBe(true);
    expect(state().loadedPreset!.amp.gain).toBe(first);
    expect(state().unsavedChanges).toBe(true);
    const saves = session.log
      .entries()
      .filter((e) => 'type' in e && e.type === 'SavePresetRequest');
    expect(saves).toHaveLength(1);
  });

  it("keeps each pedal's Snapshots apart", async () => {
    const { save } = await demo();
    await save();
    const other = await demo({ data: { ...DEMO_DATA, serial: 'OTHER-PEDAL' } });
    for (let i = 0; i < 11; i++) await other.save();

    expect(await listSnapshots(SERIAL)).toHaveLength(1);
    expect(await listSnapshots('OTHER-PEDAL')).toHaveLength(10);
    expect(await listSnapshots('NOBODY')).toEqual([]);
  });

  it('fails when it cannot be stored, so that the Save writes nothing', async () => {
    const { session } = await demo();
    await expect(addSnapshot({ pedal: 'x', settings: () => 0 } as never)).rejects.toThrow();
    vi.stubGlobal('indexedDB', undefined);
    expect(await finished(session.save())).toBe(false);
    expect(session.log.export()).not.toContain('SavePresetRequest');
  });
});

describe('Snapshots of Stored Settings that are not all read', () => {
  /** The pedal leaves the next `times` requests of `type` unanswered. */
  function unanswered(
    device: Awaited<ReturnType<typeof demo>>['device'],
    type: number,
    times = 99,
  ) {
    const write = device.write.bind(device);
    let left = times;
    return vi.spyOn(device, 'write').mockImplementation(async (frame) => {
      if (parseFrame(frame).type === type && left > 0) left--;
      else await write(frame);
    });
  }
  const reload = (session: Awaited<ReturnType<typeof demo>>['session']) =>
    session.perform({ type: 'selectPreset', index: 0 });

  it('records a given-up read, and tries none again for it', async () => {
    const { session, device, settle } = await demo();
    const write = unanswered(device, T.CabSettingsRequest);
    reload(session);
    await wait(20_000);
    expect(session.readingStored).toBe(false);
    write.mockClear();

    for (let i = 0; i < 2; i++) {
      const before = Date.now();
      expect(await finished(session.save())).toBe(true);
      // Nothing is waited for: `finished` itself takes a little over 2 s.
      expect(Date.now() - before).toBeLessThan(3000);
      await settle();
    }
    const sent = write.mock.calls.map(([frame]) => parseFrame(frame).type);
    expect(sent).not.toContain(T.CabSettingsRequest);
    expect((await listSnapshots(SERIAL)).map((s) => s.missing)).toEqual([['cab'], ['cab']]);
  });

  it('waits for a read that takes longer than 4 s', async () => {
    const { session, device } = await demo();
    unanswered(device, T.CabSettingsRequest, 2);
    reload(session);
    await wait(500);
    expect(await finished(session.save())).toBe(true);

    const [snapshot] = await listSnapshots(SERIAL);
    expect(snapshot!.settings.cabIr.level).not.toBeNull();
    expect(snapshot!.missing).toBeUndefined();
  });

  it('counts an FX Block switched off before its read as missing', async () => {
    const { session, state } = await demo();
    const { fxBlocks } = state().loadedPreset!;
    const on = FX_BLOCKS.filter((b) => fxBlocks[b].enabled && fxBlocks[b].values?.length);
    const block = on.at(-1)!;
    reload(session);
    while (session.storedSettings(0) === null) await wait(1);
    session.perform({ type: 'setFxEnabled', block, on: false });
    await wait(10_000);

    expect(session.readingStored).toBe(false);
    expect(await finished(session.save())).toBe(true);
    expect((await listSnapshots(SERIAL))[0]!.missing).toEqual([block]);
  });

  it('does not take values from before the load for a given-up part', async () => {
    const { session, device, state } = await demo();
    const { fxBlocks } = state().loadedPreset!;
    const on = FX_BLOCKS.filter((b) => fxBlocks[b].enabled && fxBlocks[b].values?.length);
    unanswered(device, T.FxParameterReadRequest);
    reload(session);
    await wait(30_000);
    for (let i = 0; i < 2; i++) expect(await finished(session.save())).toBe(true);

    for (const snapshot of await listSnapshots(SERIAL)) {
      expect(snapshot.missing).toEqual(on);
      expect(snapshot.settings.fxBlocks[on[0]!]!.values).toBeUndefined();
    }
  });

  it('keeps a part given up though a later read of it answers', async () => {
    const { session, device, settle } = await demo();
    const spy = unanswered(device, T.CabSettingsRequest);
    reload(session);
    await wait(20_000);
    spy.mockRestore();
    // The pedal says that something changed, so the cab settings are read for the panel.
    const read = vi.spyOn(device, 'write');
    // A BypassControl that names no slot: something changed, read the state again.
    packets(T.BypassControl, { event: 1 }).forEach((packet) => device.onFrame!(packet));
    await settle();
    expect(read.mock.calls.map(([f]) => parseFrame(f).type)).toContain(T.CabSettingsRequest);

    expect(session.missingStored).toEqual(['cab']);
    expect(session.storedSettings(0)!.cabIr.level).toBeNull();
  });

  it.each(['a Preset change on the pedal', 'a lost connection'])(
    'ends the wait at %s, with nothing written',
    async (what) => {
      const { session, device } = await demo();
      unanswered(device, T.CabSettingsRequest);
      reload(session);
      await wait(500);
      const saving = session.save();
      await wait(500);
      if (what === 'a lost connection') device.drop();
      else device.pressFootswitch('b1');

      expect(await finished(saving)).toBe(false);
      expect(session.log.export()).not.toContain('SavePresetRequest');
      expect(await listSnapshots(SERIAL)).toEqual([]);
    },
  );

  it('writes nothing of a restore if the pedal changes the Preset during its wait', async () => {
    const { session, device } = await demo();
    const settings = session.storedSettings(0)!;
    // The values from before the load are still shown, while their new reads are not in.
    unanswered(device, T.FxParameterReadRequest);
    reload(session);
    await wait(500);
    const shown = session.store.getState();
    expect(session.readingStored).toBe(true);
    expect(shown.cabSettings).not.toBeNull();
    expect(
      FX_BLOCKS.every(
        (b) => !shown.loadedPreset!.fxBlocks[b].enabled || shown.loadedPreset!.fxBlocks[b].values,
      ),
    ).toBe(true);
    const applying = applySettings(session, settings, { confirmMic: async () => true });
    await wait(500);
    const perform = vi.spyOn(session, 'perform');
    device.pressFootswitch('b1');
    await wait(60_000);

    expect((await applying).done).toBe(false);
    expect(perform).not.toHaveBeenCalled();
  });

  it('ends the wait when the state is never reported', async () => {
    const { session, device } = await demo();
    unanswered(device, T.StateRequest);
    reload(session);
    await wait(60_000);
    expect(session.readingStored).toBe(false);
  });
});
