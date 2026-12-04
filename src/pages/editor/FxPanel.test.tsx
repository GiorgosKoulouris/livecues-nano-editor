import { act, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  FX_BLOCKS,
  FX_MODELS,
  fxParamReadRequest,
  isSwitchParam,
  setFxEnabled,
  setFxModel,
  setFxParam,
  fxModelById,
  type FxBlock,
  type FxModel,
} from '../../codec';
import { parseFrame } from '../../codec/frame';
import { MessageType as T } from '../../codec/messageTypes';
import { toHex } from '../../codec/testing.fixtures';
import { DEMO_DATA, copyPreset } from '../../demo/data';
import type { DemoOptions } from '../../demo/device';
import { open } from './testing.fixtures';

const STAGE = {
  pre1: 'Pre FX 1',
  pre2: 'Pre FX 2',
  post1: 'Post FX 1',
  post2: 'Post FX 2',
  post3: 'Post FX 3',
} as const;

/** The Demo Device with every FX Block of the first Preset on, or off. */
function allBlocks(enabled: boolean): DemoOptions {
  const first = copyPreset(DEMO_DATA.presets[0]!);
  for (const block of FX_BLOCKS) first.fxBlocks[block].enabled = enabled;
  return { data: { ...DEMO_DATA, presets: DEMO_DATA.presets.with(0, first) } };
}

const panel = (block: FxBlock) => within(screen.getByRole('region', { name: STAGE[block] }));
const power = (block: FxBlock) => screen.getByRole('switch', { name: STAGE[block] });

type User = Awaited<ReturnType<typeof open>>['user'];

async function choose(user: User, name: string, option: string) {
  screen.getByRole('combobox', { name }).focus();
  await user.keyboard('{Enter}');
  await user.click(screen.getByRole('option', { name: option }));
}

/** Waits for the controls of every parameter of the Model. */
async function rendersParameters(block: FxBlock, model: FxModel) {
  const shown = panel(block);
  await vi.waitFor(
    () => {
      expect(shown.getByRole('combobox', { name: 'Model' })).toHaveTextContent(model.name);
      for (const param of model.params) {
        const choiceRole = isSwitchParam(param) ? 'switch' : 'combobox';
        const role = param.kind === 'range' ? 'slider' : choiceRole;
        expect(shown.getByRole(role, { name: param.name })).toBeInTheDocument();
      }
    },
    { timeout: 3000 },
  );
}

describe('FX Blocks', () => {
  // Each Model in the first FX Block that offers it.
  it.each(FX_BLOCKS)(
    'selects every Model of the catalogue that %s is first to offer, with its parameters',
    async (block) => {
      const models = FX_MODELS.filter((model) => model.blocks[0] === block);
      const { user, session } = await open(STAGE[block], allBlocks(true));
      for (const model of models) {
        await choose(user, 'Model', model.name);
        await rendersParameters(block, model);
        // Rendered from the pedal's values for this Model.
        await vi.waitFor(
          () =>
            expect(session.store.getState().loadedPreset!.fxBlocks[block].values).toHaveLength(
              model.params.length,
            ),
          { timeout: 3000 },
        );
      }
    },
    120_000,
  );

  it('has an FX Block first to offer every Model', () => {
    expect(FX_MODELS.every((model) => FX_BLOCKS.includes(model.blocks[0]!))).toBe(true);
  });

  it.each([
    ['pre1', ['Overdrive', 'Utility', 'Wah/Filter', 'Compressor', 'Pitch']],
    ['pre2', ['Overdrive', 'Utility', 'Wah/Filter', 'Compressor', 'Pitch']],
    ['post1', ['Utility/EQ', 'Modulation']],
    ['post2', ['Utility/EQ', 'Delay']],
    ['post3', ['Utility/EQ', 'Reverb']],
  ] as const)('offers %s its Categories only, each with its glyph', async (block, categories) => {
    const { user } = await open(STAGE[block]);
    screen.getByRole('combobox', { name: 'Model' }).focus();
    await user.keyboard('{Enter}');
    const groups = screen.getAllByRole('group');
    for (const [i, category] of categories.entries()) {
      expect(groups[i]).toHaveAccessibleName(category);
      expect(groups[i]!.querySelector('svg')).toBeInTheDocument();
    }
    expect(groups).toHaveLength(categories.length);
    expect(screen.getAllByRole('option')).toHaveLength(
      FX_MODELS.filter((m) => m.blocks.includes(block)).length,
    );
  });

  it('shows the Category tint on the panel header', async () => {
    await open('Post FX 3');
    const heading = screen.getByRole('heading', { name: 'Post FX 3' });
    const header = heading.parentElement!;
    expect(header.querySelector('[data-category="delayReverb"]')).toBeInTheDocument();
    expect(header).toHaveTextContent('Reverb');
  });

  it('never reads an FX Block that is off', async () => {
    const { user, write, session } = await open('Pre FX 1', allBlocks(false));
    const reads = () =>
      write.mock.calls.filter(([f]) => parseFrame(f).type === T.FxParameterReadRequest);
    // From the start, connecting included.
    write.mockClear();
    act(() => session.disconnect());
    await user.click(await screen.findByRole('button', { name: 'Connect' }));
    await screen.findByRole('list', { name: 'Signal Chain' });
    expect(panel('pre1').getByText('Switch on to edit its settings')).toBeInTheDocument();
    expect(panel('pre1').queryByRole('slider')).not.toBeInTheDocument();

    await choose(user, 'Model', 'OD250');
    await vi.waitFor(() =>
      expect(write.mock.calls.map(([f]) => toHex(f))).toContain(toHex(setFxModel('pre1', 3))),
    );
    // Past the read-back and the reads that follow it.
    await act(() => new Promise((resolve) => setTimeout(resolve, 1000)));
    expect(panel('pre1').getByRole('combobox', { name: 'Model' })).toHaveTextContent('OD250');
    expect(reads()).toEqual([]);

    // The same spy does see the read of a block that is on.
    await user.click(power('pre1'));
    await vi.waitFor(() => expect(reads()).toHaveLength(1), { timeout: 3000 });
    expect(toHex(reads()[0]![0])).toBe(toHex(fxParamReadRequest('pre1')));
  });

  it('switches an FX Block on and off', async () => {
    const { user, sent } = await open('Pre FX 1', allBlocks(false));
    expect(power('pre1')).not.toBeChecked();
    await user.click(power('pre1'));
    expect(power('pre1')).toBeChecked();
    await panel('pre1').findAllByRole('slider', {}, { timeout: 3000 });
    await user.click(power('pre1'));
    expect(panel('pre1').queryByRole('slider')).not.toBeInTheDocument();
    await vi.waitFor(() =>
      expect(sent()).toEqual([
        toHex(setFxEnabled('pre1', true)),
        toHex(setFxEnabled('pre1', false)),
      ]),
    );
  });

  it('sends knobs, keys and choice lists, and disables what depends on sync', async () => {
    const model = FX_MODELS.find((m) => m.name === 'Analog Delay')!;
    const index = (name: string) => model.params.findIndex((p) => p.name === name);
    const sync = index('Sync');
    const note = index('Sync Note');
    const timed = model.params.findIndex((p) => p.dependsOn?.sync === 'off');
    const { user, sent } = await open('Post FX 2', allBlocks(true));
    await rendersParameters('post2', fxModelById(model.id)!);
    const shown = panel('post2');
    const time = () => shown.getByRole('slider', { name: model.params[timed]!.name });
    const notes = () => shown.getByRole('combobox', { name: 'Sync Note' });
    expect(notes()).toBeDisabled();
    expect(time()).not.toHaveAttribute('aria-disabled');

    await user.click(shown.getByRole('switch', { name: 'Sync' }));
    expect(notes()).toBeEnabled();
    expect(time()).toHaveAttribute('aria-disabled', 'true');

    await choose(user, 'Sync Note', '1/4');
    const options = model.params[note]!;
    const quarter = options.kind === 'choice' ? options.options.indexOf('1/4') : -1;
    await vi.waitFor(() =>
      expect(sent()).toEqual([
        toHex(setFxParam('post2', model, sync, 1)),
        toHex(setFxParam('post2', model, note, quarter)),
      ]),
    );
  });
});
