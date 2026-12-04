import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FX_BLOCKS } from '../../codec';
import { DEMO_DATA } from '../../demo/data';
import { parsePresetFile } from '../../session';
import { open } from './testing.fixtures';

const LONG = { timeout: 5000 };

afterEach(() => vi.restoreAllMocks());

/** Catches what the editor downloads. */
function downloads() {
  const files: { name: string; text: () => Promise<string> }[] = [];
  let blob: Blob;
  URL.createObjectURL = (b) => ((blob = b as Blob), 'blob:x');
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    const saved = blob;
    files.push({ name: this.download, text: () => saved.text() });
  });
  return files;
}

async function connected() {
  const editor = await open('Amp');
  const key = await screen.findByRole('button', { name: 'Export' });
  await waitFor(() => expect(key).toBeEnabled(), LONG);
  await waitFor(() => expect(editor.session.store.getState().cabSettings).not.toBeNull(), LONG);
  return { ...editor, key };
}

const prompt = () => screen.findByRole('dialog', { name: /Briefly switch on \d FX Blocks?/ });

async function exportFile(answer: 'Yes' | 'No') {
  const files = downloads();
  const editor = await connected();
  await editor.user.click(editor.key);
  await editor.user.click(within(await prompt()).getByRole('button', { name: answer }));
  await waitFor(() => expect(files).toHaveLength(1), { timeout: 10_000 });
  const result = parsePresetFile(await files[0]!.text());
  if (!result.ok) throw new Error('not a Preset File');
  return { ...editor, name: files[0]!.name, file: result.file };
}

const offBlocks = FX_BLOCKS.filter((b) => !DEMO_DATA.presets[0]!.fxBlocks[b].enabled);

describe('export', () => {
  it('on Yes switches the FX Blocks that are off on, reads them and switches them back off', async () => {
    const { session, file, name } = await exportFile('Yes');
    expect(name).toBe('Glass Clean.nanopreset.json');
    for (const block of offBlocks) {
      expect(file.settings.fxBlocks[block]!.values).toBeDefined();
      expect(file.settings.fxBlocks[block]!.enabled).toBe(false);
      expect(session.store.getState().loadedPreset!.fxBlocks[block].enabled).toBe(false);
    }
  });

  it('on No records Model and off only, and changes nothing', async () => {
    const { sent, file } = await exportFile('No');
    expect(sent()).toEqual([]);
    for (const block of offBlocks) {
      const { model } = DEMO_DATA.presets[0]!.fxBlocks[block];
      expect(file.settings.fxBlocks[block]).toEqual({ model, enabled: false });
    }
  });
});

describe('import', () => {
  const choose = async (user: Awaited<ReturnType<typeof open>>['user'], text: string) =>
    user.upload(
      screen.getByTestId('preset-file'),
      new File([text], 'x.nanopreset.json', { type: 'application/json' }),
    );

  async function turnOn() {
    localStorage.setItem('nanoeditor.experimentalActions', 'on');
    window.dispatchEvent(new StorageEvent('storage'));
    return screen.findByRole('button', { name: 'Import EXP' });
  }

  it('is offered only with Experimental Actions on', async () => {
    await connected();
    expect(screen.queryByRole('button', { name: /^Import/ })).not.toBeInTheDocument();
    expect(await turnOn()).toBeEnabled();
  });

  it('says what is wrong with a file it cannot take', async () => {
    const { user, sent } = await connected();
    await turnOn();
    await choose(user, '{"format":"nano-cortex-preset","version":1}');
    const dialog = await screen.findByRole('dialog', { name: 'Import failed' });
    expect(dialog).toHaveTextContent('another editor');
    expect(sent()).toEqual([]);
  });

  it('warns of a Capture and a Cab/IR that differ from the file, naming both', async () => {
    const { user, file } = await exportFile('No');
    await turnOn();
    const { settings } = file;
    await choose(
      user,
      JSON.stringify({
        format: 'livecues-nanoeditor-preset',
        version: 1,
        firmware: '2.3.0',
        name: 'Theirs',
        exported: '2026-01-01T00:00:00Z',
        ...settings,
        capture: { ...settings.capture, slot: 3, name: 'Plexi Lead' },
        cabIr: { ...settings.cabIr, name: 'My Cab' },
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Imported “Theirs”' }, LONG);
    expect(dialog).toHaveTextContent(
      `This Preset expects “Plexi Lead” in Capture Slot 3; your pedal has “${DEMO_DATA.captureSlots[2]}”.`,
    );
    expect(dialog).toHaveTextContent('This Preset expects “My Cab” in Cab Slot 2;');
    expect(dialog).toHaveTextContent('Press Save to keep it.');
  });

  it('passes the Unsaved Changes guard first', async () => {
    const { user, file, session, sent } = await exportFile('No');
    await turnOn();
    session.perform({ type: 'setAmpKnob', knob: 'gain', raw: 3 });
    await waitFor(() => expect(sent()).toHaveLength(1), LONG);
    await choose(
      user,
      JSON.stringify({
        format: 'livecues-nanoeditor-preset',
        version: 1,
        firmware: '2.3.0',
        name: 'Theirs',
        exported: '2026-01-01T00:00:00Z',
        ...file.settings,
      }),
    );
    const guard = await screen.findByRole('dialog', { name: 'Unsaved Changes' });
    await user.click(within(guard).getByRole('button', { name: 'Cancel' }));
    expect(sent()).toHaveLength(1);
  });
});
