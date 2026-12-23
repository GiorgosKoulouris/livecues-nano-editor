import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoDevice } from '../../demo/device';
import { Session } from '../../session';
import { EditorPage } from './EditorPage';
import { withExperimental } from './experimental.fixtures';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

/** One visit of the editor; the switch does not need a pedal. */
function visit() {
  const session = new Session(new DemoDevice());
  render(<EditorPage session={session} demo supported onTryDemo={() => {}} />);
  return userEvent.setup();
}

type User = ReturnType<typeof userEvent.setup>;

const openMenu = (user: User) => user.click(screen.getByRole('button', { name: 'Menu' }));
const item = () => screen.getByRole('menuitemcheckbox', { name: 'Experimental actions' });
const dialog = () => screen.queryByRole('dialog', { name: 'Turn on experimental actions?' });

async function toggle(user: User) {
  await openMenu(user);
  await user.click(item());
}

/** Whether the menu shows the switch as on; leaves the menu closed. */
async function isOn(user: User) {
  await openMenu(user);
  const checked = item().getAttribute('aria-checked');
  await user.keyboard('{Escape}');
  return checked === 'true';
}

const answer = (user: User, name: 'Turn on' | 'Cancel') =>
  user.click(screen.getByRole('button', { name }));

it('is left out while no action is experimental', async () => {
  const user = visit();
  await openMenu(user);
  expect(screen.getByRole('menuitem', { name: 'Copy log' })).toBeInTheDocument();
  expect(screen.queryByRole('menuitemcheckbox')).not.toBeInTheDocument();
});

describe('Experimental actions switch', () => {
  withExperimental('swap');

  it('is off by default', async () => {
    const user = visit();
    expect(await isOn(user)).toBe(false);
  });

  it('asks to back up in Cortex Cloud, and turns on only when confirmed', async () => {
    const user = visit();
    await toggle(user);
    expect(dialog()).toHaveAccessibleDescription(/Back up your Presets in Cortex Cloud first/);
    expect(dialog()).toHaveAccessibleDescription(/in beta, still under development/);
    expect(dialog()).toHaveAccessibleDescription(/change or lose Presets/);

    await answer(user, 'Turn on');
    expect(dialog()).not.toBeInTheDocument();
    expect(await isOn(user)).toBe(true);
  });

  it.each([
    ['Cancel', (user: User) => answer(user, 'Cancel')],
    ['Escape', (user: User) => user.keyboard('{Escape}')],
  ])('stays off after %s, and asks again next time', async (_, refuse) => {
    const user = visit();
    await toggle(user);
    await refuse(user);
    expect(dialog()).not.toBeInTheDocument();
    expect(await isOn(user)).toBe(false);

    await toggle(user);
    expect(dialog()).toBeInTheDocument();
  });

  it('remembers the choice, and confirms only once per browser', async () => {
    let user = visit();
    await toggle(user);
    await answer(user, 'Turn on');

    cleanup();
    user = visit();
    expect(await isOn(user)).toBe(true);

    await toggle(user);
    expect(await isOn(user)).toBe(false);
    cleanup();
    user = visit();
    expect(await isOn(user)).toBe(false);

    await toggle(user);
    expect(dialog()).not.toBeInTheDocument();
    expect(await isOn(user)).toBe(true);
  });

  it('works for the visit when storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const user = visit();
    expect(await isOn(user)).toBe(false);
    await toggle(user);
    await answer(user, 'Turn on');
    expect(await isOn(user)).toBe(true);
    await toggle(user);
    expect(await isOn(user)).toBe(false);
  });
});
