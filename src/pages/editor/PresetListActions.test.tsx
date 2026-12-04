import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_DATA } from '../../demo/data';
import { DemoDevice } from '../../demo/device';
import { MessageType as T } from '../../codec/messageTypes';
import { listSnapshots } from '../../session';
import { open } from './testing.fixtures';

const LONG = { timeout: 8000 };
const names = DEMO_DATA.presets.map((preset) => preset.name);

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
afterEach(() => vi.unstubAllGlobals());

async function connected(experimental = true) {
  if (experimental) localStorage.setItem('nanoeditor.experimentalActions', 'on');
  const editor = await open('Amp');
  const { session, user, writes } = editor;
  const state = session.store.getState;
  await waitFor(() => expect(session.readingStored).toBe(false), LONG);
  const row = (number: number) =>
    screen.getByRole('button', {
      name: new RegExp(`^${String(number).padStart(2, '0')} `),
    });
  const choose = async (number: number, item: string) => {
    const slot = String(number).padStart(2, '0');
    await user.click(screen.getByRole('button', { name: `Actions for slot ${slot}` }));
    await user.click(await screen.findByRole('menuitem', { name: `${item} EXP` }));
  };
  const drag = (from: number, to: number) => {
    fireEvent.dragStart(row(from));
    fireEvent.dragOver(row(to));
    fireEvent.drop(row(to));
  };
  const idle = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), LONG);
  const edit = async () => {
    session.perform({ type: 'setAmpKnob', knob: 'gain', raw: 3 });
    await waitFor(() => expect(state().unsavedChanges).toBe(true));
  };
  const sentTypes = () => writes().map((frame) => frame.at(-4)!);
  const listed = () => state().presetNames!.slice(0, 4);
  return { ...editor, state, row, choose, drag, idle, edit, sentTypes, listed };
}

describe('Preset list actions', () => {
  it('are out of reach while Experimental Actions are off', async () => {
    const { row, drag, sentTypes } = await connected(false);
    expect(screen.queryByRole('button', { name: /^Actions for slot/ })).toBeNull();
    expect(screen.queryByText('Drag a row to Move it')).toBeNull();
    expect(row(1).closest('li')).not.toHaveAttribute('draggable');
    drag(1, 3);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sentTypes()).toEqual([]);
  });

  it('Copies the live sound over another slot and loads it, without a Snapshot', async () => {
    const { user, state, choose, idle, edit, sentTypes, listed } = await connected();
    await edit();
    await choose(3, 'Copy current sound here');
    const dialog = await screen.findByRole('dialog', { name: 'Copy to slot 03?' });
    expect(dialog).toHaveAccessibleDescription(
      `Preset 3 “${names[2]}” will be replaced. It can’t be restored.`,
    );
    const field = within(dialog).getByRole('textbox', { name: 'Preset name' });
    await user.type(field, names[0]!);
    await user.click(within(dialog).getByRole('button', { name: 'Copy EXP' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('already has this name');
    await user.clear(field);
    await user.type(field, 'Fresh Copy{Enter}');
    await idle();
    expect(listed()).toEqual([names[0], names[1], 'Fresh Copy', names[3]]);
    await waitFor(() => expect(state().loadedPreset?.index).toBe(2), LONG);
    expect(state().loadedPreset!.amp.gain).toBe(3);
    expect(state().unsavedChanges).toBe(false);
    expect(sentTypes().indexOf(T.SavePresetRequest)).toBeLessThan(
      sentTypes().indexOf(T.SetPresetSlotsRequest),
    );
    expect(await listSnapshots(state().serial!)).toEqual([]);
  }, 20_000);

  it('Moves a dragged Preset, shifting those between, and re-reads', async () => {
    const { state, drag, idle, listed } = await connected();
    drag(1, 3);
    await idle();
    expect(listed()).toEqual([names[1], names[2], names[0], names[3]]);
    expect(state().loadedPreset?.index).toBe(2);
    expect(state().footswitches).toEqual({ a1: 2, b1: 0, a2: 1, b2: 3 });
  }, 20_000);

  it('Moves only once the guard has resolved Unsaved Changes, discarding them', async () => {
    const { user, state, drag, idle, edit, sentTypes, listed } = await connected();
    const gain = state().loadedPreset!.amp.gain;
    await edit();
    drag(1, 2);
    const guard = await screen.findByRole('dialog', { name: 'Unsaved Changes' });
    expect(sentTypes()).not.toContain(T.MovePresetRequest);
    await user.click(within(guard).getByRole('button', { name: 'Discard' }));
    await idle();
    expect(listed()).toEqual([names[1], names[0], names[2], names[3]]);
    await waitFor(() => expect(state().loadingPreset).toBeNull(), LONG);
    expect(state().loadedPreset!.amp.gain).toBe(gain);
    expect(state().unsavedChanges).toBe(false);
  }, 20_000);

  it.each([
    [1, 4],
    [4, 1],
    [2, 3],
  ])(
    'Swaps slots %i and %i, leaving the others where they were',
    async (a, b) => {
      const { user, choose, idle, listed } = await connected();
      await choose(a, 'Swap with…');
      const dialog = await screen.findByRole('dialog', { name: new RegExp(`^Swap Preset ${a} `) });
      await user.click(within(dialog).getByRole('combobox', { name: 'Swap with' }));
      await user.click(await screen.findByRole('option', { name: `0${b} ${names[b - 1]}` }));
      await user.click(within(dialog).getByRole('button', { name: 'Swap EXP' }));
      await idle();
      const expected = names.slice(0, 4);
      [expected[a - 1], expected[b - 1]] = [names[b - 1]!, names[a - 1]!];
      expect(listed()).toEqual(expected);
    },
    20_000,
  );

  it('Deletes another Preset, warning that it cannot be restored', async () => {
    const { user, state, choose, idle, listed } = await connected();
    await choose(3, 'Delete');
    const dialog = await screen.findByRole('dialog', {
      name: `Delete Preset 3 “${names[2]}”?`,
    });
    expect(dialog).toHaveAccessibleDescription('It can’t be restored.');
    await user.click(within(dialog).getByRole('button', { name: 'Delete EXP' }));
    await idle();
    expect(listed()).toEqual([names[0], names[1], '', names[3]]);
    expect(await listSnapshots(state().serial!)).toEqual([]);
  }, 20_000);

  it('reads the names again when the pedal does not answer', async () => {
    const { pedal, session, listed } = await connected();
    // `pedal.write` is the spy already.
    const write = (frame: Uint8Array) => DemoDevice.prototype.write.call(pedal, frame);
    // The Move arrives, but its answer is lost.
    const deliver = pedal.onFrame;
    vi.mocked(pedal.write).mockImplementation(async (frame) => {
      if (frame.at(-4) !== T.MovePresetRequest) return write(frame);
      pedal.onFrame = () => {};
      await write(frame);
      await new Promise((resolve) => setTimeout(resolve, 200));
      pedal.onFrame = deliver;
    });
    expect(await session.move(0, 1)).toBe(false);
    expect(listed()).toEqual([names[1], names[0], names[2], names[3]]);
  }, 20_000);

  it('takes a Snapshot before deleting the Loaded Preset, past the guard', async () => {
    const { user, state, choose, idle, edit, listed } = await connected();
    const gain = state().loadedPreset!.amp.gain;
    await edit();
    await choose(1, 'Delete');
    const dialog = await screen.findByRole('dialog', { name: /^Delete Preset 1 / });
    expect(dialog).toHaveAccessibleDescription('A Snapshot of it is taken first.');
    await user.click(within(dialog).getByRole('button', { name: 'Delete EXP' }));
    const guard = await screen.findByRole('dialog', { name: 'Unsaved Changes' });
    await user.click(within(guard).getByRole('button', { name: 'Discard' }));
    await idle();
    expect(listed()[0]).toBe('');
    const [snapshot] = await listSnapshots(state().serial!);
    expect(snapshot).toMatchObject({ name: names[0], index: 0 });
    expect(snapshot!.settings.amp.gain).toBe(gain);
    expect(state().unsavedChanges).toBe(false);
  }, 20_000);
});
