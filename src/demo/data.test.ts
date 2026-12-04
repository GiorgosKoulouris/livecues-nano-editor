// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { FX_BLOCKS, fxModelById } from '../codec/index.ts';
import { DEMO_DATA, factoryDefault } from './data.ts';

const { presets, captureSlots, cabSlots, factoryCaptures, factoryCabs, footswitches } = DEMO_DATA;

describe('the Demo Device data', () => {
  it('has 12 example Presets and the factory default in the other slots', () => {
    expect(presets).toHaveLength(64);
    expect(presets.filter((p) => p.name !== '')).toHaveLength(12);
    for (const preset of presets.filter((p) => p.name === '')) {
      expect(preset).toEqual(factoryDefault());
    }
  });

  it('names its Presets as the pedal would accept', () => {
    const names = presets.map((p) => p.name).filter(Boolean);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name.length).toBeGreaterThanOrEqual(4);
  });

  it('fills the slots from the factory Library', () => {
    expect(captureSlots).toHaveLength(25);
    expect(cabSlots).toHaveLength(5);
    for (const name of captureSlots) expect(factoryCaptures).toContain(name);
    for (const cab of cabSlots) expect(factoryCabs).toContain(cab.name);
    for (const index of Object.values(footswitches)) expect(presets[index]?.name).toBeTruthy();
  });

  it('gives each FX Block a Model it offers, with all its parameters', () => {
    for (const preset of presets) {
      for (const block of FX_BLOCKS) {
        const { model, values } = preset.fxBlocks[block];
        expect(fxModelById(model)?.blocks).toContain(block);
        expect(values).toHaveLength(fxModelById(model)!.params.length);
      }
    }
  });

  it('contains no personal names', () => {
    // Two of the factory Captures are named after a player; they are left out.
    expect(JSON.stringify(DEMO_DATA)).not.toMatch(/john/i);
  });
});
