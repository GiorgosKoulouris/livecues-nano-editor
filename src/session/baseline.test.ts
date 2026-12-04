// @vitest-environment node
/** The Stored Settings through their own interface: no transport, no timers. */
import { describe, expect, it } from 'vitest';
import { FX_BLOCKS, type CabSettings } from '../codec/index.ts';
import { StoredSettings, type StoredPart } from './baseline.ts';
import type { LivePreset } from './store.ts';

/** Pre FX 1 and 2 are on with parameters (Green 808); the other blocks are off. */
const preset = (change: Partial<LivePreset> = {}) =>
  ({
    index: 3,
    gate: { enabled: true, reduction: 20 },
    capture: { slot: 1, name: 'Amp', volumeDb: 0 },
    amp: { gain: 1, bass: 2, mid: 3, treble: 4, level: 5 },
    cabIr: { slot: 1, name: 'Cab' },
    fxBlocks: Object.fromEntries(
      FX_BLOCKS.map((block, i) => [block, { model: 27, enabled: i < 2, values: null }]),
    ),
    ...change,
  }) as LivePreset;

const pre1 = FX_BLOCKS[0]!;
const pre2 = FX_BLOCKS[1]!;

const cab = { level: -3, highPass: 80, lowPass: 8000 } as CabSettings;

const read = (values: number[] = [1, 2, 3]) => {
  const p = preset();
  for (const block of [pre1, pre2]) p.fxBlocks[block] = { ...p.fxBlocks[block], values };
  return p;
};

const source = (p = preset()) => ({
  preset: p,
  cabSettings: null,
  captureSlots: null,
  cabSlots: null,
});

/** `coming`: what the session still has reads of. */
function stored() {
  const coming = new Set<StoredPart | 'dump'>(['dump', 'cab', ...FX_BLOCKS]);
  const settings = new StoredSettings((part) => coming.has(part));
  /** The session's reads of `part` are over. */
  const over = (...parts: (StoredPart | 'dump')[]) => {
    parts.forEach((part) => coming.delete(part));
    settings.changed();
  };
  return { settings, coming, over };
}

/** Whether `promise` has resolved by now. */
async function resolved(promise: Promise<void>) {
  let done = false;
  void promise.then(() => (done = true));
  await new Promise((resolve) => setImmediate(resolve));
  return done;
}

function filling() {
  const all = stored();
  all.settings.dumped(source(), { unsaved: false });
  return all;
}

describe('Stored Settings', () => {
  it('awaits a dump, then asks for every part to be read', () => {
    const { settings } = stored();
    expect(settings.status).toEqual({ kind: 'awaiting' });
    expect(settings.settings(3)).toBeNull();
    expect(settings.dumped(source(), { unsaved: false })).toEqual(['cab', ...FX_BLOCKS]);
    expect(settings.status).toEqual({ kind: 'filling', missing: ['cab', pre1, pre2] });
    // A later dump of the same load changes nothing.
    expect(settings.dumped(source(), { unsaved: false })).toEqual([]);
  });

  it('is complete once every part that needs a read has answered', async () => {
    const { settings } = filling();
    const settled = settings.settled();
    settings.readCab(cab, preset());
    settings.readFx(pre1, read());
    settings.changed();
    expect(await resolved(settled)).toBe(false);
    settings.readFx(pre2, read());
    settings.changed();

    expect(await resolved(settled)).toBe(true);
    expect(settings.status).toEqual({ kind: 'complete' });
    expect(settings.reading).toBe(false);
    expect(settings.settings(3)!.cabIr.level).toBe(-3);
    expect(settings.settings(3)!.fxBlocks[pre1]!.values).toEqual([1, 2, 3]);
    expect(settings.settings(4)).toBeNull();
  });

  it('needs no cab settings while the Cab/IR is bypassed', () => {
    const { settings } = stored();
    const bypassed = preset({ cabIr: { slot: null, enabled: false, name: null } });
    settings.dumped(source(bypassed), { unsaved: false });
    expect(settings.missing).toEqual([pre1, pre2]);
  });

  it('settles with what is missing once the rest is given up, and keeps it out', async () => {
    const { settings } = filling();
    const settled = settings.settled();
    settings.readCab(cab, preset());
    settings.giveUp(pre1);
    expect(await resolved(settled)).toBe(false);
    settings.giveUp(pre2);

    expect(await resolved(settled)).toBe(true);
    expect(settings.status).toEqual({ kind: 'givenUp', missing: [pre1, pre2] });
    settings.readFx(pre1, read());
    expect(settings.missing).toEqual([pre1, pre2]);
  });

  it('settles once no read of a missing part is on its way', async () => {
    const { settings, over } = filling();
    const settled = settings.settled();
    over(...FX_BLOCKS);
    expect(await resolved(settled)).toBe(false);
    over('cab');
    expect(await resolved(settled)).toBe(true);
    expect(settings.status).toEqual({ kind: 'givenUp', missing: ['cab', pre1, pre2] });
  });

  it('settles with nothing when no dump comes', async () => {
    const { settings, over } = stored();
    const settled = settings.settled();
    over('dump');
    expect(await resolved(settled)).toBe(true);
    expect(settings.status).toEqual({ kind: 'unknown' });
  });

  it('is unknown where the dump had Unsaved Changes', () => {
    const { settings } = stored();
    expect(settings.dumped(source(), { unsaved: true })).toEqual([]);
    expect(settings.status).toEqual({ kind: 'unknown' });
    expect(settings.reading).toBe(false);
    expect(settings.settings(3)).toBeNull();
  });

  it('takes no values from before the load', () => {
    const { settings } = stored();
    settings.dumped(source(read()), { unsaved: false });
    expect(settings.missing).toEqual(['cab', pre1, pre2]);
  });

  it.each([
    [{ type: 'setCabLevel', db: -7 } as const, 'cab' as const],
    [{ type: 'setFxParam', block: pre1, model: 27, param: 0, value: 0 } as const, pre1],
  ])('does not fill what was edited before it was read: %o', (action, part) => {
    const { settings } = filling();
    settings.edited(action);
    settings.readCab(cab, preset());
    settings.readFx(pre1, read());
    expect(settings.missing).toContain(part);
  });

  it('settles when an edit closes the last part still to come', async () => {
    const { settings } = filling();
    settings.readFx(pre1, read());
    settings.readFx(pre2, read());
    const settled = settings.settled();
    settings.edited({ type: 'setCabLevel', db: -7 });
    expect(await resolved(settled)).toBe(true);
  });

  it('ends the wait when the Preset is replaced, and starts over', async () => {
    const { settings } = filling();
    const settled = settings.settled();
    settings.reset();
    expect(await resolved(settled)).toBe(true);
    expect(settings.status).toEqual({ kind: 'awaiting' });
    expect(settings.index).toBeNull();
  });

  it('takes what a confirmed Save stored, leaving out what was not read', () => {
    const { settings } = filling();
    settings.readFx(pre1, read());
    const confirmed = settings.saving({ ...source(read([9])), cabSettings: cab });
    expect(settings.settings(3)!.fxBlocks[pre1]!.values).toEqual([1, 2, 3]);
    confirmed();
    expect(settings.settings(3)!.fxBlocks[pre1]!.values).toEqual([9]);
    expect(settings.missing).toEqual(['cab', pre2]);
  });

  it('takes nothing from a Save confirmed after the Preset was replaced', () => {
    const { settings } = filling();
    const confirmed = settings.saving(source(read()));
    settings.reset();
    confirmed();
    expect(settings.settings(3)).toBeNull();
  });
});
