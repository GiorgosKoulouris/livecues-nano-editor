import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';

describe('Dialog', () => {
  it('renders nothing while closed', () => {
    render(<Dialog open={false} onOpenChange={() => {}} title="Unsaved changes" />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is named by its title and described by its description', () => {
    render(
      <Dialog open onOpenChange={() => {}} title="Unsaved changes" description="Save them first?">
        <button>Save</button>
      </Dialog>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Unsaved changes' });
    expect(dialog).toHaveAccessibleDescription('Save them first?');
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('asks to close on Escape', async () => {
    const onOpenChange = vi.fn();
    render(<Dialog open onOpenChange={onOpenChange} title="Unsaved changes" />);
    await userEvent.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
