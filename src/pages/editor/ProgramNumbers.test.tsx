import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { open } from './testing.fixtures';

const key = () => screen.getByRole('button', { name: 'PC numbers' });
const row = (slot: string) => screen.getByRole('button', { name: new RegExp(`^${slot} `) });

beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function listed() {
  const editor = await open('Amp');
  await screen.findByRole('button', { name: /^64 / });
  return editor;
}

describe('Program Change numbers in the Preset list', () => {
  it('are off at first', async () => {
    await listed();
    expect(key()).toHaveTextContent('PC');
    expect(key()).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText(/^PC \d/)).not.toBeInTheDocument();
  });

  it('are shown and hidden by the PC key, 0 to 63, on unnamed rows too', async () => {
    const { user, session } = await listed();
    const unnamed = session.store.getState().presetNames!.indexOf('');
    expect(unnamed).toBeGreaterThan(-1);
    await user.click(key());
    expect(key()).toHaveAttribute('aria-pressed', 'true');
    expect(row('01')).toHaveAccessibleName(/^01 Glass Clean PC 0$/);
    expect(row('64')).toHaveAccessibleName(/ PC 63$/);
    expect(row(String(unnamed + 1).padStart(2, '0'))).toHaveAccessibleName(
      new RegExp(`Unnamed PC ${unnamed}$`),
    );
    await user.click(key());
    expect(key()).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText(/^PC \d/)).not.toBeInTheDocument();
    expect(row('01')).toHaveAccessibleName('01 Glass Clean');
  });

  it('are still on when the editor is opened again', async () => {
    const { user } = await listed();
    await user.click(key());
    cleanup();
    await listed();
    expect(key()).toHaveAttribute('aria-pressed', 'true');
    expect(row('01')).toHaveAccessibleName('01 Glass Clean PC 0');
  });

  it('stay with their slots after a Move', async () => {
    const { user, session } = await listed();
    await waitFor(() => expect(session.readingStored).toBe(false), { timeout: 8000 });
    await user.click(key());
    const [first, second] = session.store.getState().presetNames!;
    fireEvent.dragStart(row('01'));
    fireEvent.dragOver(row('02'));
    fireEvent.drop(row('02'));
    await waitFor(() => expect(row('01')).toHaveAccessibleName(`01 ${second} PC 0`), {
      timeout: 8000,
    });
    expect(row('02')).toHaveAccessibleName(`02 ${first} PC 1`);
  }, 20_000);

  it('are a matter of the display only: the key writes nothing to the pedal', async () => {
    const { user, sent } = await listed();
    await user.click(key());
    await user.click(key());
    expect(sent()).toEqual([]);
  });

  // Last: the choice that storage refused outlives the test.
  it('can be switched on when storage is blocked', async () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    const { user } = await listed();
    expect(key()).toHaveAttribute('aria-pressed', 'false');
    key().focus();
    await user.keyboard('{Enter}');
    expect(key()).toHaveAttribute('aria-pressed', 'true');
    expect(row('01')).toHaveAccessibleName('01 Glass Clean PC 0');
  });
});
