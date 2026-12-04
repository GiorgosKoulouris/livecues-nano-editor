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
const group = (name: string) =>
  within(screen.getByRole('group', { name }))
    .getAllByRole('option')
    .map((option) => option.textContent);

async function choose(user: User, name: string, groupName: string, option: string) {
  await openList(user, name);
  const items = within(await screen.findByRole('group', { name: groupName }, LONG));
  await user.click(items.getByRole('option', { name: option }));
}

/** The Library is read last when connecting. */
const libraryRead = (session: Session) =>
  vi.waitFor(() => expect(session.store.getState().library).not.toBeNull(), LONG);

const dialog = () => screen.getByRole('dialog', { name: 'Load from the Library' });

describe('Library Captures', () => {
  it('lists the banks, then the factory and user Library, alphabetically', async () => {
    const data = { ...DEMO_DATA, userCaptures: ['Zed 10', 'amp 2', 'Amp 10'] };
    const { user } = await open('Capture', { data });
    await openList(user, 'Capture Slot');
    const labels = screen.getAllByRole('group').map((g) => g.getAttribute('aria-labelledby'));
    expect(labels.map((id) => document.getElementById(id!)!.textContent)).toEqual([
      'Bank 1',
      'Bank 2',
      'Bank 3',
      'Bank 4',
      'Bank 5',
      'Library · Factory',
      'Library · User',
    ]);
    expect(group('Library · User')).toEqual(['amp 2', 'Amp 10', 'Zed 10']);
    expect(group('Library · Factory')[0]).toBe('Aggi 751 31');
  });

  it('asks for a slot, the one in use at first, and says who it changes', async () => {
    const { user, sent } = await open('Capture');
    await choose(user, 'Capture Slot', 'Library · Factory', 'Anima Fuzz 8');
    expect(dialog()).toHaveAccessibleDescription(/every Preset that uses it/);
    expect(choice('Load into')).toHaveTextContent('7 US Prince 65 4');
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(sent()).toEqual([]);
  });

  it('loads into slot 7, whose name changes everywhere', async () => {
    const { user, sent, session } = await open('Capture');
    await choose(user, 'Capture Slot', 'Library · Factory', 'Anima Fuzz 8');
    await user.click(within(dialog()).getByRole('button', { name: 'Load' }));
    const load = loadCaptureSlot(7, { source: 'factory', index: 22, name: 'Anima Fuzz 8' });
    await vi.waitFor(
      () => expect(sent()).toEqual([toHex(load), toHex(selectCaptureSlot(7))]),
      LONG,
    );
    await vi.waitFor(() => {
      expect(session.store.getState().captureSlots![6]).toBe('Anima Fuzz 8');
      expect(session.store.getState().loadedPreset!.capture.name).toBe('Anima Fuzz 8');
      expect(choice('Capture Slot')).toHaveTextContent('7 Anima Fuzz 8');
    }, LONG);
    await openList(user, 'Capture Slot');
    expect(group('Bank 2')[1]).toBe('7 Anima Fuzz 8');
  });

  it('loads into another slot and switches to it', async () => {
    const { user, sent } = await open('Capture');
    await choose(user, 'Capture Slot', 'Library · Factory', 'Anima Fuzz 8');
    await openList(user, 'Load into');
    await user.click(screen.getByRole('option', { name: /^25 / }));
    await user.click(within(dialog()).getByRole('button', { name: 'Load' }));
    await vi.waitFor(() => expect(sent()).toContain(toHex(selectCaptureSlot(25))), LONG);
    await vi.waitFor(
      () => expect(choice('Capture Slot')).toHaveTextContent('25 Anima Fuzz 8'),
      LONG,
    );
  });

  it('asks for the Capture to be switched on first', async () => {
    const { user, sent } = await open('Capture');
    await user.click(screen.getByRole('button', { name: 'Bypass' }));
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    await choose(user, 'Capture Slot', 'Library · Factory', 'Anima Fuzz 8');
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
    await openList(user, 'Cab Slot');
    expect(group('Library · Factory Cabs')).toHaveLength(10);
    expect(group('Library · User IRs')).toEqual(['My IR']);
    expect(screen.getAllByRole('option')).toHaveLength(5 + 10 + 1);
  });

  it('loads into the slot in use and selects it, even when bypassed', async () => {
    const { user, sent, session } = await open('Cab/IR');
    await libraryRead(session);
    await user.click(screen.getByRole('button', { name: 'Bypass' }));
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    await choose(user, 'Cab Slot', 'Library · Factory Cabs', '115 Amped Modern');
    expect(dialog()).toHaveAccessibleDescription(/every Preset that uses it/);
    expect(choice('Load into')).toHaveTextContent(/^2 /);
    await user.click(within(dialog()).getByRole('button', { name: 'Load' }));
    const load = loadCabSlot(2, { source: 'factory', index: 2, name: '115 Amped Modern' });
    await vi.waitFor(
      () => expect(sent().slice(1)).toEqual([toHex(load), toHex(selectCabSlot(2))]),
      LONG,
    );
    await vi.waitFor(
      () => expect(choice('Cab Slot')).toHaveTextContent('2 115 Amped Modern'),
      LONG,
    );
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
