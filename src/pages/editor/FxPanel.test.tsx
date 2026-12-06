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

/** Opens the Model picker of the open FX Block and picks the Model by name. */
async function chooseModel(user: User, model: string) {
  await user.click(screen.getByRole('button', { name: /^Model / }));
  await user.click(screen.getByRole('option', { name: model }));
}

/** Waits for the controls of every parameter of the Model. */
async function rendersParameters(block: FxBlock, model: FxModel) {
  const shown = panel(block);
  await vi.waitFor(
    () => {
      expect(shown.getByRole('button', { name: /^Model / })).toHaveTextContent(model.name);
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
        await chooseModel(user, model.name);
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

  const accessibleName = (el: Element) =>
    el.getAttribute('aria-label') ??
    (el.getAttribute('aria-labelledby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ')
      .trim();

  /** The names of the controls Tab visits from the Model key, until focus leaves the panel. */
  async function tabOrder(user: User, count: number) {
    await user.click(screen.getByRole('button', { name: /^Model / }));
    await user.keyboard('{Escape}');
    const names: string[] = [];
    for (let i = 0; i < count; i++) {
      await user.tab();
      names.push(accessibleName(document.activeElement!));
    }
    return names;
  }

  it('tabs through an ungrouped Model in reading order, Output last', async () => {
    const { user } = await open('Pre FX 1', allBlocks(true));
    await chooseModel(user, 'Chief BD2');
    await rendersParameters('pre1', fxModelById(18)!);
    expect(await tabOrder(user, 3)).toEqual(['Gain', 'Tone', 'Volume']);
  });

  it('shows Dual Delay as its 7 groups with Output last, and tabs group by group', async () => {
    const { user } = await open('Post FX 2', allBlocks(true));
    await chooseModel(user, 'Dual Delay');
    const model = FX_MODELS.find((m) => m.name === 'Dual Delay')!;
    await rendersParameters('post2', model);
    const groups = within(screen.getByRole('region', { name: 'Post FX 2' })).getAllByRole('group');
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual([
      'Left',
      'Right',
      'Feedback',
      'Dynamics',
      'Tone',
      'Modulation',
      'Output',
    ]);
    // Left: its switch, then its knobs (Sync Note L is disabled while Sync L is off).
    expect(await tabOrder(user, 3)).toEqual(['Sync L', 'Delay Time L', 'Feedback L']);
  });

  it('has an FX Block first to offer every Model', () => {
    expect(FX_MODELS.every((model) => FX_BLOCKS.includes(model.blocks[0]!))).toBe(true);
  });

  it.each([
    [
      'pre1',
      ['Drive', 'Dynamics', 'Tone', 'Pitch'],
      ['Overdrive', 'Compressor', 'Utility', 'Wah/Filter', 'Pitch'],
    ],
    [
      'pre2',
      ['Drive', 'Dynamics', 'Tone', 'Pitch'],
      ['Overdrive', 'Compressor', 'Utility', 'Wah/Filter', 'Pitch'],
    ],
    ['post1', ['Tone', 'Modulation'], ['Utility/EQ', 'Modulation']],
    ['post2', ['Tone', 'Time'], ['Utility/EQ', 'Delay']],
    ['post3', ['Tone', 'Time'], ['Utility/EQ', 'Reverb']],
  ] as const)(
    'offers %s its Models only, by Role and Category, each Category with its glyph and count',
    async (block, roles, categories) => {
      const { user } = await open(STAGE[block]);
      await user.click(screen.getByRole('button', { name: /^Model / }));
      const grid = screen.getByRole('listbox', { name: STAGE[block] });
      expect(
        within(grid)
          .getAllByRole('heading', { hidden: true })
          .map((h) => h.textContent),
      ).toEqual(roles);
      const groups = within(grid).getAllByRole('group');
      expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(categories);
      for (const group of groups) {
        expect(group.querySelector('svg')).toBeInTheDocument();
        expect(group).toHaveTextContent(`· ${within(group).getAllByRole('option').length}`);
      }
      expect(screen.getAllByRole('option')).toHaveLength(
        FX_MODELS.filter((m) => m.blocks.includes(block)).length,
      );
      expect(screen.getByRole('combobox', { name: 'Filter Models' })).toHaveFocus();
    },
  );

  it('narrows the grid by name, moves with the arrow keys and picks with Enter', async () => {
    const { user, sent } = await open('Pre FX 1', allBlocks(true));
    await user.click(screen.getByRole('button', { name: /^Model / }));
    await user.keyboard('od');
    const names = screen.getAllByRole('option').map((o) => o.textContent!);
    expect(names.length).toBeGreaterThan(1);
    expect(names.every((n) => n.toLowerCase().includes('od'))).toBe(true);
    await user.keyboard('{ArrowDown}');
    const second = screen.getAllByRole('option')[1]!;
    expect(screen.getByRole('combobox', { name: 'Filter Models' })).toHaveAttribute(
      'aria-activedescendant',
      second.id,
    );
    await user.keyboard('{Enter}');
    const model = FX_MODELS.find((m) => m.name === names[1])!;
    await vi.waitFor(() => expect(sent()).toContain(toHex(setFxModel('pre1', model.id))));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(panel('pre1').getByRole('button', { name: /^Model / })).toHaveTextContent(names[1]!);
  });

  it('returns with no change on Esc or Back to Controls, and when another stage is chosen', async () => {
    const { user, sent } = await open('Pre FX 1', allBlocks(true));
    const model = panel('pre1').getByRole('button', { name: /^Model / });
    await user.click(model);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Model / })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: /^Model / }));
    await user.click(screen.getByRole('button', { name: 'Back to Controls' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Model / }));
    await user.click(
      within(screen.getByRole('list', { name: 'Signal Chain' })).getByRole('button', {
        name: /Post FX 1/,
      }),
    );
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Post FX 1' })).toBeInTheDocument();
    expect(sent()).toEqual([]);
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

    await chooseModel(user, 'OD250');
    await vi.waitFor(() =>
      expect(write.mock.calls.map(([f]) => toHex(f))).toContain(toHex(setFxModel('pre1', 3))),
    );
    // Past the read-back and the reads that follow it.
    await act(() => new Promise((resolve) => setTimeout(resolve, 1000)));
    expect(panel('pre1').getByRole('button', { name: /^Model / })).toHaveTextContent('OD250');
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
