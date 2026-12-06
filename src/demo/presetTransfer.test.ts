// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { offBlocksToRead, readSettings } from '../session/presetSettings.ts';
import {
  applyFile,
  exportPreset,
  type Answer,
  type Ask,
  type Question,
} from '../session/presetTransfer.ts';
import type { StoredPart } from '../session/baseline.ts';
import { connectedDemo, wait } from './testing.fixtures.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Answers each question from `answers`, and keeps the questions asked. */
function scripted(...answers: Answer[]) {
  const asked: Question[] = [];
  const ask = async (question: Question) => {
    asked.push(question);
    return answers.shift() ?? 'no';
  };
  return { ask: ask as Ask, asked };
}

describe('exporting the Loaded Preset', () => {
  it('asks once about the FX Blocks that are off, and on No records them as they are', async () => {
    const demo = await connectedDemo();
    const off = offBlocksToRead(demo.state().loadedPreset!);
    const { ask, asked } = scripted('no');

    const outcome = exportPreset(demo.session, ask);
    await wait(60_000);
    const result = await outcome;

    expect(asked).toEqual([{ kind: 'readOffBlocks', count: off.length }]);
    if (result.kind !== 'exported') throw new Error(result.kind);
    expect(result.unread).toEqual([]);
    for (const block of off) expect(result.settings.fxBlocks[block]!.values).toBeUndefined();
    expect(result.name).toBe(demo.session.presetName(demo.state().loadedPreset!.index));
    expect(demo.state().unsavedChanges).toBe(false);
  });

  it('on Yes reads them, and leaves them off with the Unsaved Changes that costs', async () => {
    const demo = await connectedDemo();
    const off = offBlocksToRead(demo.state().loadedPreset!);

    const outcome = exportPreset(demo.session, scripted('yes').ask);
    await wait(60_000);
    const result = await outcome;

    if (result.kind !== 'exported') throw new Error(result.kind);
    expect(result.unread).toEqual([]);
    for (const block of off) {
      expect(result.settings.fxBlocks[block]!.values!.length).toBeGreaterThan(0);
      expect(demo.state().loadedPreset!.fxBlocks[block].enabled).toBe(false);
    }
  });

  it('on Cancel reads and changes nothing', async () => {
    const demo = await connectedDemo();

    const outcome = exportPreset(demo.session, scripted('cancel').ask);
    await wait(60_000);

    expect(await outcome).toEqual({ kind: 'cancelled' });
    expect(demo.state().unsavedChanges).toBe(false);
  });

  it('fails rather than export another Preset when the Loaded Preset changes during the question', async () => {
    const demo = await connectedDemo();
    const ask = (async () => {
      demo.session.perform({ type: 'selectPreset', index: 1 });
      await wait(3000);
      return 'no' as const;
    }) as Ask;

    const outcome = exportPreset(demo.session, ask);
    await wait(60_000);

    expect(await outcome).toEqual({ kind: 'failed' });
  });

  it('fails once the connection is gone', async () => {
    const demo = await connectedDemo();
    const outcome = exportPreset(demo.session, scripted('yes').ask);
    demo.session.disconnect();
    await wait(60_000);

    expect(await outcome).toEqual({ kind: 'failed' });
  });
});

describe('applying settings to the Loaded Preset', () => {
  async function withOtherMic() {
    const demo = await connectedDemo();
    const read = readSettings(demo.session, { readOffBlocks: false });
    await wait(60_000);
    const { settings } = (await read)!;
    const was = settings.cabIr.factory!;
    settings.cabIr = { ...settings.cabIr, factory: { mic: 'Condenser 414', position: 6 } };
    return { demo, settings, was };
  }

  it.each([
    ['yes', 'micLoaded', { mic: 'Condenser 414', position: 6 }],
    ['no', 'micKept', undefined],
  ] as const)('asks about the mic, and on %s says %s', async (answer, kind, now) => {
    const { demo, settings, was } = await withOtherMic();
    const { ask, asked } = scripted(answer);

    const applying = applyFile(demo.session, { settings }, ask);
    await wait(60_000);
    const outcome = await applying;

    expect(asked).toEqual([
      { kind: 'loadMic', change: expect.objectContaining({ mic: 'Condenser 414', position: 6 }) },
    ]);
    expect(outcome).toMatchObject({ kind: 'applied', done: true });
    expect(outcome.kind === 'applied' && outcome.warnings.map((w) => w.kind)).toEqual([kind]);
    await demo.reconnect();
    expect(demo.state().cabSettings?.factory).toMatchObject(now ?? was);
  });

  it('says what a Snapshot lacked, in the outcome', async () => {
    const { demo, settings } = await withOtherMic();
    const missing: StoredPart[] = ['cab'];

    const applying = applyFile(demo.session, { settings, missing }, scripted('no').ask);
    await wait(60_000);

    expect(await applying).toMatchObject({ kind: 'applied', missing });
  });

  it('is not done when the connection goes away', async () => {
    const { demo, settings } = await withOtherMic();
    const applying = applyFile(demo.session, { settings }, scripted('no').ask);
    demo.session.disconnect();
    await wait(60_000);

    expect(await applying).toMatchObject({ kind: 'applied', done: false });
  });
});
