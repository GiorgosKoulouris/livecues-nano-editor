import { screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_DATA } from '../../demo/data';
import { parsePresetFile } from '../../session';
import { open } from './testing.fixtures';

const LONG = { timeout: 5000 };

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function connected() {
  const editor = await open('Amp');
  const { session } = editor;
  const state = session.store.getState;
  await waitFor(() => expect(session.readingStored).toBe(false), LONG);
  const save = () => editor.user.click(screen.getByRole('button', { name: 'Save' }));
  const edit = async (raw: number) => {
    session.perform({ type: 'setAmpKnob', knob: 'gain', raw });
    await waitFor(() => expect(state().unsavedChanges).toBe(true));
  };
  const saved = () => waitFor(() => expect(state().unsavedChanges).toBe(false), LONG);
  const openList = async () => {
    await editor.user.click(screen.getByRole('button', { name: 'Menu' }));
    await editor.user.click(await screen.findByRole('menuitem', { name: 'Snapshots' }));
    return screen.findByRole('dialog', { name: 'Snapshots' });
  };
  return { ...editor, state, save, edit, saved, openList };
}

const experimentalOn = () => {
  localStorage.setItem('nanoeditor.experimentalActions', 'on');
  window.dispatchEvent(new StorageEvent('storage'));
};

describe('Snapshots', () => {
  it('lists one for each Save, with name, slot and time, and exports it', async () => {
    let blob: Blob | undefined;
    URL.createObjectURL = (b) => ((blob = b as Blob), 'blob:x');
    URL.revokeObjectURL = () => {};
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const { user, state, save, edit, saved, openList } = await connected();
    const first = state().loadedPreset!.amp.gain;
    for (const raw of [200, 100]) {
      await edit(raw);
      await save();
      await saved();
    }

    const dialog = await openList();
    await waitFor(() => expect(within(dialog).getAllByRole('listitem')).toHaveLength(2));
    const oldest = within(dialog).getAllByRole('listitem')[1]!;
    expect(oldest).toHaveTextContent('Glass Clean');
    expect(oldest).toHaveTextContent('Slot 01');
    expect(oldest.querySelector('time')).toHaveTextContent(String(new Date().getFullYear()));
    expect(within(dialog).queryByRole('button', { name: /Restore/ })).not.toBeInTheDocument();

    await user.click(within(oldest).getByRole('button', { name: 'Export' }));
    const result = parsePresetFile(await blob!.text());
    expect(result.ok && result.file.settings.amp.gain).toBe(first);
  });

  it('restores past the Unsaved Changes guard, as Unsaved Changes', async () => {
    const { user, state, save, edit, saved, openList } = await connected();
    const first = state().loadedPreset!.amp.gain;
    await edit(200);
    await save();
    await saved();
    await edit(3);
    experimentalOn();

    const dialog = await openList();
    await user.click(await within(dialog).findByRole('button', { name: 'Restore EXP' }));
    const guard = await screen.findByRole('dialog', { name: 'Unsaved Changes' });
    await user.click(within(guard).getByRole('button', { name: 'Discard' }));

    await screen.findByRole('dialog', { name: 'Restored “Glass Clean”' }, { timeout: 10_000 });
    expect(state().loadedPreset!.amp.gain).toBe(first);
    expect(state().unsavedChanges).toBe(true);
    expect(state().presetNames![0]).toBe(DEMO_DATA.presets[0]!.name);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('button', { name: /^01 Glass Clean/ })).toHaveTextContent('*');
  }, 20_000);

  it('asks before a Save that no Snapshot can be taken for', async () => {
    const { session, user, save, edit, saved } = await connected();
    await edit(200);
    const stored = vi.spyOn(session, 'storedSettings').mockReturnValue(null);

    await save();
    const dialog = await screen.findByRole('dialog', { name: 'Save without a Snapshot?' });
    expect(dialog).toHaveTextContent('No Snapshot can be taken');
    expect(session.log.export()).not.toContain('SavePresetRequest');

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await saved();
    stored.mockRestore();
  });

  it('says in the guard that its Save takes no Snapshot', async () => {
    const { session, user, edit } = await connected();
    await edit(200);
    vi.spyOn(session, 'storedSettings').mockReturnValue(null);

    await user.click(screen.getByRole('button', { name: /02 Edge of Breakup/ }));

    const guard = await screen.findByRole('dialog', { name: 'Unsaved Changes' });
    expect(guard).toHaveTextContent('No Snapshot can be taken');
  });
});
