import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Dropdown } from './Dropdown';

const options = [
  { value: 'green', label: 'Green 808' },
  { value: 'tape', label: 'Tape' },
];

describe('Dropdown', () => {
  it('is a closed combobox named by its label, showing the choice', () => {
    render(<Dropdown label="Model" options={options} value="tape" onValueChange={() => {}} />);
    const trigger = screen.getByRole('combobox', { name: 'Model' });
    expect(trigger).toHaveTextContent('Tape');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens from the keyboard and reports the new choice', async () => {
    const onValueChange = vi.fn();
    render(<Dropdown label="Model" options={options} value="tape" onValueChange={onValueChange} />);
    screen.getByRole('combobox').focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('option', { name: 'Tape', selected: true })).toBeInTheDocument();
    await userEvent.keyboard('{ArrowUp}{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('green');
  });

  it('can be disabled', () => {
    render(
      <Dropdown label="Model" options={options} value="tape" onValueChange={() => {}} disabled />,
    );
    expect(screen.getByRole('combobox')).toBeDisabled();
  });
});
