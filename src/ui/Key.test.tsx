import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Key } from './Key';
import { KEY_VARIANTS } from './keyVariants';

describe('Key', () => {
  it.each(KEY_VARIANTS)('is a button named by its content in the %s variant', (variant) => {
    render(<Key variant={variant}>Save</Key>);
    const key = screen.getByRole('button', { name: 'Save' });
    expect(key).toHaveAttribute('data-variant', variant);
    expect(key).toHaveAttribute('type', 'button');
  });

  it('is a normal key by default', () => {
    render(<Key>Save</Key>);
    expect(screen.getByRole('button')).toHaveAttribute('data-variant', 'normal');
  });

  it('carries an EXP legend, in its name too', () => {
    render(<Key exp>Delete</Key>);
    expect(screen.getByRole('button', { name: 'Delete EXP' })).toBeInTheDocument();
  });

  it('reports presses, and none while disabled', async () => {
    const onClick = vi.fn();
    const { rerender } = render(<Key onClick={onClick}>Tap</Key>);
    await userEvent.click(screen.getByRole('button'));
    rerender(
      <Key onClick={onClick} disabled>
        Tap
      </Key>,
    );
    await userEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button')).toBeDisabled();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('exposes a held-down state', () => {
    render(<Key aria-pressed>Tuner</Key>);
    expect(screen.getByRole('button', { name: 'Tuner', pressed: true })).toBeInTheDocument();
  });
});
