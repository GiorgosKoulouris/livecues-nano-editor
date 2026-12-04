import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { parseFrame } from '../../codec/frame';
import { MessageType as T } from '../../codec/messageTypes';
import { assignFootswitch } from '../../codec/commands';
import { toHex } from '../../codec/testing.fixtures';
import { DEMO_DATA } from '../../demo/data';
import { open } from './testing.fixtures';

const LONG = { timeout: 8000 };
const names = DEMO_DATA.presets.map((preset) => preset.name);

async function connected(experimental = true) {
  if (experimental) localStorage.setItem('nanoeditor.experimentalActions', 'on');
  const editor = await open('Amp');
  const { session, user, writes } = editor;
  const state = session.store.getState;
  await waitFor(() => expect(session.readingStored).toBe(false), LONG);
  const strip = () => within(screen.getByRole('region', { name: 'Footswitches' }));
  const slots = () =>
    strip()
      .getAllByRole('listitem')
      .map((item) => item.textContent);
  const assign = async (slot: string, number: number) => {
    await user.click(strip().getByRole('button', { name: new RegExp(`^${slot} `) }));
    const dialog = await screen.findByRole('dialog', { name: `Assign Footswitch Slot ${slot}` });
    await user.click(within(dialog).getByRole('combobox', { name: 'Preset' }));
    const option = `${String(number).padStart(2, '0')} ${names[number - 1]}`;
    await user.click(await screen.findByRole('option', { name: option }));
    await user.click(within(dialog).getByRole('button', { name: 'Assign EXP' }));
  };
  const edit = async () => {
    session.perform({ type: 'setAmpKnob', knob: 'gain', raw: 3 });
    await waitFor(() => expect(state().unsavedChanges).toBe(true));
  };
  const assignments = () => writes().filter((f) => parseFrame(f).type === T.SetPresetSlotsRequest);
  return { ...editor, state, strip, slots, assign, edit, assignments };
}

const held = (slot: string, number: number) =>
  `${slot} ${String(number).padStart(2, '0')} ${names[number - 1]}`;

describe('the Footswitch strip', () => {
  it('shows what each Footswitch Slot holds, with no keys while experimental is off', async () => {
    const { strip, slots } = await connected(false);
    expect(slots()).toEqual([held('A1', 1), held('B1', 2), held('A2', 3), held('B2', 4)]);
    expect(strip().queryByRole('button')).toBeNull();
  }, 20_000);

  it('assigns Preset 5 to B2, sending only that slot, and updates', async () => {
    const { slots, assign, assignments } = await connected();
    await assign('B2', 5);
    await waitFor(() => expect(slots()[3]).toBe(`${held('B2', 5)} EXP`), LONG);
    expect(assignments().map(toHex)).toEqual([toHex(assignFootswitch('b2', 4))]);
    expect(screen.queryByRole('dialog')).toBeNull();
  }, 20_000);

  it('asks the Unsaved Changes guard first, where Cancel sends nothing', async () => {
    const { user, state, slots, assign, edit, assignments } = await connected();
    const gain = state().loadedPreset!.amp.gain;
    await edit();
    await assign('B2', 5);
    const guard = await screen.findByRole('dialog', { name: 'Unsaved Changes' });
    await user.click(within(guard).getByRole('button', { name: 'Cancel' }));
    expect(assignments()).toEqual([]);
    expect(state().unsavedChanges).toBe(true);

    await assign('B2', 5);
    const again = await screen.findByRole('dialog', { name: 'Unsaved Changes' });
    await user.click(within(again).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(slots()[3]).toBe(`${held('B2', 5)} EXP`), LONG);
    await waitFor(() => expect(state().loadedPreset!.amp.gain).toBe(gain), LONG);
    expect(state().unsavedChanges).toBe(false);
  }, 20_000);

  it('follows the pedal, and drops its question when the Loaded Preset changes', async () => {
    const { user, pedal, strip } = await connected();
    await user.click(strip().getByRole('button', { name: /^A1 / }));
    expect(screen.getByRole('dialog')).toBeVisible();
    act(() => pedal.pressFootswitch('b1'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), LONG);
  }, 20_000);
});
