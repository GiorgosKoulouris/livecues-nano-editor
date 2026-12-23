import { screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseFrame } from '../../codec/frame';
import { MessageType as T } from '../../codec/messageTypes';
import { DEMO_DATA } from '../../demo/data';
import { DemoDevice } from '../../demo/device';
import { parsePresetFile } from '../../session';
import { withExperimental } from './experimental.fixtures';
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

describe('Snapshots while restoring is experimental', () => {
  withExperimental('snapshotRestore');

  it('lists them for export only, until Experimental Actions are on', async () => {
    localStorage.removeItem('nanoeditor.experimentalActions');
    const { save, edit, saved, openList } = await connected();
    await edit(200);
    await save();
    await saved();
    const dialog = await openList();
    expect(await within(dialog).findByRole('button', { name: 'Export' })).toBeEnabled();
    expect(within(dialog).queryByRole('button', { name: /Restore/ })).not.toBeInTheDocument();
    expect(dialog).toHaveAccessibleDescription(/turn on Experimental actions in the menu/);
  });
});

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
    expect(within(oldest).getByRole('button', { name: 'Restore' })).toBeEnabled();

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

    const dialog = await openList();
    await user.click(await within(dialog).findByRole('button', { name: 'Restore' }));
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

    await user.click(screen.getByRole('button', { name: /^02 Edge of Breakup/ }));

    const guard = await screen.findByRole('dialog', { name: 'Unsaved Changes' });
    expect(guard).toHaveTextContent('No Snapshot can be taken');
  });
});

describe('Snapshots of Stored Settings that are not all read', () => {
  /** The Preset is loaded again, and its cab settings are not answered. */
  async function reloadedWithoutCab() {
    const editor = await connected();
    const write = (frame: Uint8Array) => DemoDevice.prototype.write.call(editor.pedal, frame);
    editor.write.mockImplementation(async (frame) => {
      if (parseFrame(frame).type !== T.CabSettingsRequest) await write(frame);
    });
    editor.session.perform({ type: 'selectPreset', index: 0 });
    await waitFor(() => expect(editor.session.storedSettings(0)).not.toBeNull(), LONG);
    // Given up after three tries of 4 s.
    const givenUp = () =>
      waitFor(() => expect(editor.session.readingStored).toBe(false), { timeout: 20_000 });
    return { ...editor, givenUp };
  }

  it('waits at Save, then names what is missing and saves if asked to', async () => {
    const { session, user, save, edit, saved, openList, givenUp } = await reloadedWithoutCab();
    await edit(200);

    await save();
    expect(await screen.findByRole('dialog', { name: 'Save' })).toHaveTextContent('Still reading');
    await givenUp();
    const dialog = await screen.findByRole('dialog', { name: 'Save with an incomplete Snapshot?' });
    expect(dialog).toHaveTextContent('will lack the settings of Cab/IR');
    expect(session.log.export()).not.toContain('SavePresetRequest');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await saved();

    const list = await openList();
    const entry = await within(list).findByRole('listitem');
    expect(entry).toHaveTextContent('Lacks the settings of Cab/IR');
    await user.click(within(entry).getByRole('button', { name: 'Restore' }));
    const told = await screen.findByRole(
      'dialog',
      { name: 'Restored “Glass Clean”' },
      { timeout: 10_000 },
    );
    expect(told).toHaveTextContent('lacks the settings of Cab/IR, so they were not restored');
  }, 60_000);

  it('saves with no question once a read waited for arrives', async () => {
    const { session, write, pedal, save, edit, saved } = await connected();
    const original = (frame: Uint8Array) => DemoDevice.prototype.write.call(pedal, frame);
    let dropped = false;
    write.mockImplementation(async (frame) => {
      if (parseFrame(frame).type === T.CabSettingsRequest && !dropped) dropped = true;
      else await original(frame);
    });
    session.perform({ type: 'selectPreset', index: 0 });
    await waitFor(() => expect(session.storedSettings(0)).not.toBeNull(), LONG);
    await edit(200);

    await save();
    await screen.findByRole('dialog', { name: 'Save' });
    await waitFor(() => expect(session.log.export()).toContain('SavePresetRequest'), {
      timeout: 10_000,
    });
    await saved();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  }, 20_000);

  it('drops the guard’s waiting Save when the pedal loads the Preset again', async () => {
    const { session, pedal, user, edit } = await reloadedWithoutCab();
    await edit(200);
    await user.click(screen.getByRole('button', { name: /^02 Edge of Breakup/ }));
    const guard = await screen.findByRole('dialog', { name: 'Unsaved Changes' });
    await user.click(within(guard).getByRole('button', { name: 'Save' }));

    pedal.pressFootswitch('a1');

    await waitFor(() => expect(guard).not.toBeInTheDocument(), LONG);
    expect(session.log.export()).not.toContain('SavePresetRequest');
  }, 30_000);

  it('names what is missing in the guard and before a Delete', async () => {
    const { session, user, edit, givenUp } = await reloadedWithoutCab();
    await edit(200);

    await user.click(screen.getByRole('button', { name: /^02 Edge of Breakup/ }));
    const guard = await screen.findByRole('dialog', { name: 'Unsaved Changes' });
    expect(guard).toHaveTextContent('Still reading');
    await user.click(within(guard).getByRole('button', { name: 'Save' }));
    expect(within(guard).getByRole('button', { name: 'Save' })).toBeDisabled();
    await givenUp();
    await waitFor(() => expect(guard).toHaveTextContent('will lack the settings of Cab/IR'));
    expect(within(guard).getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(session.log.export()).not.toContain('SavePresetRequest');
    await user.click(within(guard).getByRole('button', { name: 'Cancel' }));

    await user.click(screen.getByRole('button', { name: 'Actions for slot 01' }));
    await user.click(await screen.findByRole('menuitem', { name: /Delete/ }));
    const dialog = await screen.findByRole('dialog', { name: /Delete Preset 1/ });
    expect(dialog).toHaveTextContent('will lack the settings of Cab/IR');
  }, 60_000);
});
