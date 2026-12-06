import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { loadCabSlot, loadCaptureSlot, selectCabSlot, selectCaptureSlot } from '../../codec';
import { toHex } from '../../codec/testing.fixtures';
import { DEMO_DATA } from '../../demo/data';
import type { Session } from '../../session';
import { open } from './testing.fixtures';

type User = ReturnType<typeof userEvent.setup>;

const choice = (name: string) => screen.getByRole('combobox', { name });
const LONG = { timeout: 3000 };

async function openList(user: User, name: string) {
  choice(name).focus();
  await user.keyboard('{Enter}');
}
/** The Library is read last when connecting. */
const libraryRead = (session: Session) =>
  vi.waitFor(() => expect(session.store.getState().library).not.toBeNull(), LONG);

const modalGroup = (name: string) =>
  within(within(screen.getByRole('dialog')).getByRole('group', { name }))
    .getAllByRole('button')
    .map((button) => button.textContent);

const captureKey = () => screen.getByRole('button', { name: /^Capture Slot/ });

/** Opens the Capture Slot modal and takes a Library Capture, which closes it. */
async function pickCapture(user: User) {
  await user.click(captureKey());
  const items = within(await screen.findByRole('group', { name: 'Library · Factory' }, LONG));
  await user.click(items.getByRole('button', { name: 'Anima Fuzz 8' }));
}

const cabKey = () => screen.getByRole('button', { name: /^Cab Slot/ });

/** Opens the Cab Slot modal and takes a Library cab, which closes it. */
async function pickCab(user: User) {
  await user.click(cabKey());
  const items = within(await screen.findByRole('group', { name: 'Library · Factory Cabs' }, LONG));
  await user.click(items.getByRole('button', { name: '115 Amped Modern' }));
}

const dialog = () => screen.getByRole('dialog', { name: 'Load from the Library' });

describe('Library Captures', () => {
  it('lists the banks, then the factory and user Library, alphabetically', async () => {
    const data = { ...DEMO_DATA, userCaptures: ['Zed 10', 'amp 2', 'Amp 10'] };
    const { user } = await open('Capture', { data });
    await user.click(captureKey());
    const labels = within(screen.getByRole('dialog'))
      .getAllByRole('group')
      .map((g) => g.getAttribute('aria-label'));
    expect(labels).toEqual([
      'Bank 1',
      'Bank 2',
      'Bank 3',
      'Bank 4',
      'Bank 5',
      'Library · Factory',
      'Library · User',
    ]);
    expect(modalGroup('Library · User')).toEqual(['amp 2', 'Amp 10', 'Zed 10']);
    expect(modalGroup('Library · Factory')[0]).toBe('Aggi 751 31');
  });

  it('asks for a slot, the one in use at first, and says who it changes', async () => {
    const { user, sent } = await open('Capture');
    await pickCapture(user);
    expect(dialog()).toHaveAccessibleDescription(/every Preset that uses it/);
    expect(choice('Load into')).toHaveTextContent('7 US Prince 65 4');
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(sent()).toEqual([]);
  });

  it('loads into slot 7, whose name changes everywhere', async () => {
    const { user, sent, session } = await open('Capture');
    await pickCapture(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Load' }));
    const load = loadCaptureSlot(7, { source: 'factory', index: 22, name: 'Anima Fuzz 8' });
    await vi.waitFor(
      () => expect(sent()).toEqual([toHex(load), toHex(selectCaptureSlot(7))]),
      LONG,
    );
    await vi.waitFor(() => {
      expect(session.store.getState().captureSlots![6]).toBe('Anima Fuzz 8');
      expect(session.store.getState().loadedPreset!.capture.name).toBe('Anima Fuzz 8');
      expect(captureKey()).toHaveTextContent('7 Anima Fuzz 8');
    }, LONG);
    await user.click(captureKey());
    expect(modalGroup('Bank 2')[1]).toBe('7 Anima Fuzz 8');
  });

  it('loads into another slot and switches to it', async () => {
    const { user, sent } = await open('Capture');
    await pickCapture(user);
    await openList(user, 'Load into');
    await user.click(screen.getByRole('option', { name: /^25 / }));
    await user.click(within(dialog()).getByRole('button', { name: 'Load' }));
    await vi.waitFor(() => expect(sent()).toContain(toHex(selectCaptureSlot(25))), LONG);
    await vi.waitFor(() => expect(captureKey()).toHaveTextContent('25 Anima Fuzz 8'), LONG);
  });

  it('asks for the Capture to be switched on first', async () => {
    const { user, sent } = await open('Capture');
    await user.click(screen.getByRole('button', { name: 'Bypass' }));
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    await pickCapture(user);
    expect(dialog()).toHaveAccessibleDescription(/Switch the Capture on/);
    expect(within(dialog()).queryByRole('button', { name: 'Load' })).not.toBeInTheDocument();
    await user.click(within(dialog()).getByRole('button', { name: 'Close' }));
    expect(sent()).toHaveLength(1);
  });
});

describe('Library Cab/IRs', () => {
  it('lists the slots, then the factory cabs and user IRs', async () => {
    const data = { ...DEMO_DATA, userIrs: ['My IR'] };
    const { user, session } = await open('Cab/IR', { data });
    await libraryRead(session);
    await user.click(cabKey());
    expect(
      within(screen.getByRole('dialog'))
        .getAllByRole('group')
        .map((g) => g.getAttribute('aria-label')),
    ).toEqual(['Cab Slot', 'Library · Factory Cabs', 'Library · User IRs']);
    expect(modalGroup('Library · Factory Cabs')).toHaveLength(10);
    expect(modalGroup('Library · User IRs')).toEqual(['My IR']);
    expect(modalGroup('Cab Slot')).toHaveLength(5);
  });

  it('loads into the slot in use and selects it, even when bypassed', async () => {
    const { user, sent, session } = await open('Cab/IR');
    await libraryRead(session);
    await user.click(screen.getByRole('button', { name: 'Bypass' }));
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    await pickCab(user);
    expect(dialog()).toHaveAccessibleDescription(/every Preset that uses it/);
    expect(choice('Load into')).toHaveTextContent(/^2 /);
    await user.click(within(dialog()).getByRole('button', { name: 'Load' }));
    const load = loadCabSlot(2, { source: 'factory', index: 2, name: '115 Amped Modern' });
    await vi.waitFor(
      () => expect(sent().slice(1)).toEqual([toHex(load), toHex(selectCabSlot(2))]),
      LONG,
    );
    await vi.waitFor(() => expect(cabKey()).toHaveTextContent('2 115 Amped Modern'), LONG);
  });

  it('says when the pedal refuses a load', async () => {
    const { session } = await open('Cab/IR');
    session.perform({
      type: 'loadCabSlot',
      slot: 1,
      item: { source: 'user', index: 0, name: 'Not There' },
    });
    expect(await screen.findByText('Load failed', {}, LONG)).toBeInTheDocument();
  });
});
