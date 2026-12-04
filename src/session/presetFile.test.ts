// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parsePresetFile, presetFile, presetFileName } from './presetFile.ts';
import type { PresetSettings } from './presetSettings.ts';

const settings: PresetSettings = {
  gate: { enabled: true, reduction: 30 },
  capture: { slot: 3, name: 'Plexi Lead', volumeDb: -1.5 },
  amp: { gain: 1, level: 2, bass: 3, mid: 4, treble: 5 },
  cabIr: {
    slot: 1,
    name: 'Cab',
    fullName: 'Cab/Dynamic 57/2',
    level: 0,
    highPass: 20,
    lowPass: 20000,
    factory: { mic: 'Dynamic 57', position: 3 },
  },
  fxBlocks: {
    pre1: { model: 13, enabled: true, values: [5, 5] },
    post1: { model: 13, enabled: false },
  },
};
// Model 13 is a Pre FX Model only.
delete settings.fxBlocks.post1;

const about = { firmware: '2.3.0', name: 'Mine', exported: new Date('2026-01-02T03:04:05Z') };
const file = () => JSON.parse(JSON.stringify(presetFile(settings, about)));
const problem = (change: (f: ReturnType<typeof file>) => void) => {
  const changed = file();
  change(changed);
  const result = parsePresetFile(JSON.stringify(changed));
  return result.ok ? null : result.problem;
};

describe('Preset Files', () => {
  it('carries the format, the version, the firmware, the name and the time', () => {
    expect(file()).toMatchObject({
      format: 'livecues-nanoeditor-preset',
      version: 1,
      firmware: '2.3.0',
      name: 'Mine',
      exported: '2026-01-02T03:04:05.000Z',
    });
  });

  it('adds display values, by parameter name', () => {
    expect(file().fxBlocks.pre1.display).toEqual({ Gain: '5.0', Level: '5.0' });
  });

  it('reads back what it wrote', () => {
    const result = parsePresetFile(JSON.stringify(file()));
    expect(result).toMatchObject({ ok: true, file: { name: 'Mine', settings } });
  });

  it('says what is wrong', () => {
    expect(parsePresetFile('{')).toEqual({ ok: false, problem: { kind: 'notJson' } });
    expect(parsePresetFile('[]')).toEqual({ ok: false, problem: { kind: 'notPresetFile' } });
    expect(problem((f) => (f.format = 'nano-cortex-preset'))).toEqual({ kind: 'otherEditor' });
    expect(problem((f) => (f.version = 2))).toEqual({ kind: 'version', version: '2' });
    expect(problem((f) => delete f.amp.gain)).toEqual({ kind: 'missing', path: 'amp.gain' });
    expect(problem((f) => (f.amp.gain = 256))).toEqual({ kind: 'invalid', path: 'amp.gain' });
    expect(problem((f) => (f.capture.slot = 26))).toEqual({
      kind: 'invalid',
      path: 'capture.slot',
    });
    expect(problem((f) => (f.fxBlocks.pre1.values = ['a']))).toEqual({
      kind: 'invalid',
      path: 'fxBlocks.pre1.values.0',
    });
    // A Model its block does not offer, and too few values for the Model.
    expect(problem((f) => (f.fxBlocks.post1 = { model: 13, enabled: false }))).toEqual({
      kind: 'invalid',
      path: 'fxBlocks.post1.model',
    });
    expect(problem((f) => (f.fxBlocks.pre1.values = [1]))).toEqual({
      kind: 'invalid',
      path: 'fxBlocks.pre1.values',
    });
  });

  it('makes a file name any system takes', () => {
    expect(presetFileName('A/B: "C"?')).toBe('A_B_ _C__.nanopreset.json');
    expect(presetFileName('  ')).toBe('Preset.nanopreset.json');
  });
});
