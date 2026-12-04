// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FX_BLOCKS } from '../codec/index.ts';
import { parsePresetFile, presetFile } from '../session/presetFile.ts';
import { applySettings, offBlocksToRead, readSettings } from '../session/presetSettings.ts';
import { DEMO_DATA } from './data.ts';
import { connectedDemo, wait } from './testing.fixtures.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

type Demo = Awaited<ReturnType<typeof connectedDemo>>;

/** Runs a read or an apply to its end on the fake timers. */
async function run<R>(work: Promise<R>): Promise<R> {
  await wait(60_000);
  return work;
}
const read = async ({ session }: Demo, readOffBlocks = true) => {
  const result = await run(readSettings(session, { readOffBlocks }));
  if (!result) throw new Error('interrupted');
  return result;
};
const apply = (demo: Demo, settings: Parameters<typeof applySettings>[1], mic = true) =>
  run(applySettings(demo.session, settings, { confirmMic: async () => mic }));
async function load({ session }: Demo, index: number) {
  session.perform({ type: 'selectPreset', index });
  await wait(3000);
}
const onStates = ({ state }: Demo) =>
  FX_BLOCKS.map((block) => state().loadedPreset!.fxBlocks[block].enabled);
const exported = async (demo: Demo, readOffBlocks = true) => {
  const { settings } = await read(demo, readOffBlocks);
  const file = presetFile(settings, { firmware: '2.3.0', name: 'Mine', exported: new Date() });
  return JSON.stringify(file);
};
const parsed = (text: string) => {
  const result = parsePresetFile(text);
  if (!result.ok) throw new Error(JSON.stringify(result.problem));
  return result.file;
};

describe('reading the settings', () => {
  it('switches the FX Blocks that are off on to read them, and back off', async () => {
    const demo = await connectedDemo();
    const before = onStates(demo);
    const off = offBlocksToRead(demo.state().loadedPreset!);
    expect(off.length).toBeGreaterThan(0);

    const { settings, unread } = await read(demo, true);
    await demo.reconnect();

    expect(unread).toEqual([]);
    expect(onStates(demo)).toEqual(before);
    for (const block of off) {
      expect(settings.fxBlocks[block]).toMatchObject({ enabled: false });
      expect(settings.fxBlocks[block]!.values!.length).toBeGreaterThan(0);
    }
    expect(demo.session.log.export()).not.toMatch(/writeFailed|readTimedOut/);
  });

  it('records FX Blocks that are off as Model and off only, and writes nothing, when not asked', async () => {
    const demo = await connectedDemo();
    const off = offBlocksToRead(demo.state().loadedPreset!);
    const perform = vi.spyOn(demo.session, 'perform');

    const { settings } = await read(demo, false);

    expect(perform).not.toHaveBeenCalled();
    for (const block of off) {
      const { model } = demo.state().loadedPreset!.fxBlocks[block];
      expect(settings.fxBlocks[block]).toEqual({ model, enabled: false });
    }
  });

  it('stops without writing more when the pedal changes the Preset', async () => {
    const demo = await connectedDemo();
    const reading = readSettings(demo.session, { readOffBlocks: true });
    await wait(5);
    demo.device.pressFootswitch('b1');
    const perform = vi.spyOn(demo.session, 'perform');

    expect(await run(reading)).toBeNull();
    // The FX Block that was switched on is not switched off on the Preset that came.
    expect(perform).not.toHaveBeenCalled();
  });
});

describe('export then import', () => {
  it.each([0, 1, 2, 5, 40])('gives back identical settings (Preset index %i)', async (index) => {
    const demo = await connectedDemo();
    await load(demo, index);
    const original = parsed(await exported(demo));
    await load(demo, index === 3 ? 4 : 3);

    const result = await apply(demo, original.settings);

    expect(result).toEqual({ done: true, warnings: expect.any(Array) });
    expect(demo.state().unsavedChanges).toBe(true);
    await demo.reconnect();
    expect(parsed(await exported(demo)).settings).toEqual(original.settings);
  });

  it('discards the Unsaved Changes it was let past, in FX Blocks the file leaves alone', async () => {
    const demo = await connectedDemo();
    const { settings } = await read(demo, false);
    delete settings.fxBlocks.post3;
    const before = demo.state().loadedPreset!.fxBlocks.post3.enabled;
    demo.session.perform({ type: 'setFxEnabled', block: 'post3', on: !before });
    await wait(2000);

    const { warnings } = await apply(demo, settings);

    expect(demo.state().loadedPreset!.fxBlocks.post3.enabled).toBe(before);
    expect(warnings).toEqual([{ kind: 'fxMissing', block: 'post3' }]);
  });

  it('warns when a slot holds another Capture or Cab/IR than the file names', async () => {
    const demo = await connectedDemo();
    const { settings } = await read(demo, false);
    settings.capture = { ...settings.capture, slot: 3, name: 'Plexi Lead' };
    settings.cabIr = { ...settings.cabIr, slot: 2, name: 'My Cab' };

    const { warnings } = await apply(demo, settings);

    expect(warnings).toEqual([
      { kind: 'captureName', slot: 3, expected: 'Plexi Lead', actual: DEMO_DATA.captureSlots[2] },
      { kind: 'cabName', slot: 2, expected: 'My Cab', actual: DEMO_DATA.cabSlots[1]!.name },
      { kind: 'micUnset', ...settings.cabIr.factory },
    ]);
    expect(demo.state().loadedPreset!.capture.slot).toBe(3);
  });

  it('sends nothing more, and is not done, once the pedal changes the Preset', async () => {
    const demo = await connectedDemo();
    const { settings } = await read(demo, false);
    // As over Bluetooth, each write takes a while, so edits queue up.
    const send = demo.device.write.bind(demo.device);
    vi.spyOn(demo.device, 'write').mockImplementation(async (frame) => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      await send(frame);
    });
    const applying = applySettings(demo.session, settings, { confirmMic: async () => true });
    await wait(250);
    demo.device.pressFootswitch('b1');

    expect((await run(applying)).done).toBe(false);
    expect(demo.state().loadedPreset!.index).toBe(1);
    // The Preset that came is untouched: stored and clean, but for a write already on its way.
    const writes = demo.session.log.entries().flatMap((e) => (e.dir === 'tx' ? [e.type] : []));
    const changed = writes.lastIndexOf('SetPresetSlotsResponse');
    expect(writes.slice(changed + 1)).not.toContain('FxParameter');
  });

  it.each([true, false])('asks before reloading a Cab Slot for its mic (%s)', async (yes) => {
    const demo = await connectedDemo();
    const { settings } = await read(demo, false);
    const was = settings.cabIr.factory!;
    settings.cabIr = { ...settings.cabIr, factory: { mic: 'Condenser 414', position: 6 } };

    const { warnings } = await apply(demo, settings, yes);
    await demo.reconnect();

    expect(demo.state().cabSettings?.factory).toMatchObject(
      yes ? { mic: 'Condenser 414', position: 6 } : was,
    );
    expect(warnings.map((w) => w.kind)).toEqual([yes ? 'micLoaded' : 'micKept']);
  });

  it('leaves a Library Capture and an unknown Model as they are', async () => {
    const demo = await connectedDemo();
    const { settings } = await read(demo, false);
    const { capture, fxBlocks } = demo.state().loadedPreset!;
    settings.capture = { ...settings.capture, slot: 'library', name: 'Far Away' };
    settings.fxBlocks.pre1 = { model: 999999, enabled: true };

    const { warnings } = await apply(demo, settings);

    expect(warnings).toEqual([
      { kind: 'captureLibrary', name: 'Far Away' },
      { kind: 'fxUnknown', block: 'pre1' },
    ]);
    expect(demo.state().loadedPreset!.capture.slot).toBe(capture.slot);
    expect(demo.state().loadedPreset!.fxBlocks.pre1.model).toBe(fxBlocks.pre1.model);
  });

  it('bypasses what the file bypasses', async () => {
    const demo = await connectedDemo();
    const { settings } = await read(demo, false);
    settings.capture = { ...settings.capture, slot: null, name: null };
    settings.cabIr = {
      slot: null,
      name: null,
      fullName: null,
      level: null,
      highPass: null,
      lowPass: null,
    };

    expect((await apply(demo, settings)).warnings).toEqual([]);
    await demo.reconnect();

    expect(demo.state().loadedPreset!.capture.slot).toBeNull();
    expect(demo.state().loadedPreset!.cabIr.slot).toBeNull();
  });
});
