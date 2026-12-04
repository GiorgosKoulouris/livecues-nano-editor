import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { Key } from '../../ui/Key';
import {
  experimental,
  useExperimental,
  useExperimentalChoice,
  type GatedAction,
} from './experimental';

beforeEach(() => localStorage.clear());

/** A key for an action, offered as the editor offers one, with a switch to flip. */
function Offer({ action }: { action: GatedAction }) {
  const { available, exp } = useExperimental(action);
  const { on, set } = useExperimentalChoice();
  return (
    <>
      <button type="button" onClick={() => set(!on)}>
        Flip
      </button>
      {available && <Key exp={exp}>Act</Key>}
    </>
  );
}

const actionKey = () => screen.queryByRole('button', { name: /^Act/ });

describe('useExperimental', () => {
  it('lists the actions of spec §8', () => {
    expect([...experimental]).toEqual([
      'copy',
      'move',
      'swap',
      'delete',
      'footswitchAssignment',
      'presetFileImport',
      'snapshotRestore',
    ]);
  });

  it('hides an experimental action while off, and marks it EXP while on', async () => {
    const user = userEvent.setup();
    render(<Offer action="copy" />);
    expect(actionKey()).not.toBeInTheDocument();
    // Nor by keyboard: the switch is the only stop.
    await user.tab();
    await user.tab();
    expect(document.activeElement).not.toHaveTextContent('Act');

    await user.click(screen.getByRole('button', { name: 'Flip' }));
    expect(actionKey()).toHaveAccessibleName('Act EXP');
    await user.click(screen.getByRole('button', { name: 'Flip' }));
    expect(actionKey()).not.toBeInTheDocument();
  });

  it('follows the switch flipped in another tab', () => {
    render(<Offer action="delete" />);
    act(() => {
      localStorage.setItem('nanoeditor.experimentalActions', 'on');
      window.dispatchEvent(new StorageEvent('storage'));
    });
    expect(actionKey()).toBeInTheDocument();
  });

  it('treats an action that left the registry as ordinary', () => {
    const registry = experimental as Set<GatedAction>;
    registry.delete('copy');
    try {
      render(<Offer action="copy" />);
      expect(actionKey()).toHaveAccessibleName('Act');
    } finally {
      registry.add('copy');
    }
  });
});
