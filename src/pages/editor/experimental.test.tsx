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
import { withExperimental } from './experimental.fixtures';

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

it('has no action that is not verified on a pedal', () => {
  expect([...experimental]).toEqual([]);
});

describe('useExperimental', () => {
  withExperimental('swap', 'snapshotRestore');

  it('hides an experimental action while off, and marks it EXP while on', async () => {
    const user = userEvent.setup();
    render(<Offer action="swap" />);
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
    render(<Offer action="snapshotRestore" />);
    act(() => {
      localStorage.setItem('nanoeditor.experimentalActions', 'on');
      window.dispatchEvent(new StorageEvent('storage'));
    });
    expect(actionKey()).toBeInTheDocument();
  });

  it('treats an action that left the registry as ordinary', () => {
    (experimental as Set<GatedAction>).delete('swap');
    render(<Offer action="swap" />);
    expect(actionKey()).toHaveAccessibleName('Act');
  });
});
