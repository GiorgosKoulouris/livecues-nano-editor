import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CHIP_SHAPES, CHIP_TONES, StateChip } from './StateChip';

describe('StateChip', () => {
  it.each(CHIP_SHAPES)('says its word beside a drawn %s that is not read out', (shape) => {
    render(<StateChip shape={shape} tone="green" word="Connected" />);
    const chip = screen.getByText('Connected');
    const drawing = chip.querySelector('svg');
    expect(drawing).toHaveAttribute('data-shape', shape);
    expect(drawing).toHaveAttribute('aria-hidden', 'true');
  });

  it.each(CHIP_TONES)('takes the %s LED colour, unlit unless asked', (tone) => {
    render(<StateChip shape="disc" tone={tone} word="Off" />);
    expect(screen.getByText('Off')).toHaveAttribute('data-tone', tone);
    expect(screen.getByText('Off')).not.toHaveAttribute('data-lit');
  });

  it('can be lit', () => {
    render(<StateChip shape="disc" tone="green" word="Connected" lit />);
    expect(screen.getByText('Connected')).toHaveAttribute('data-lit');
  });

  it('adds only its word to the name of what holds it', () => {
    render(
      <button>
        <StateChip shape="ring" tone="amber" word="Off" />
      </button>,
    );
    expect(screen.getByRole('button', { name: 'Off' })).toBeInTheDocument();
  });
});
