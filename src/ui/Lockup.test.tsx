import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Lockup } from './Lockup';

describe('Lockup', () => {
  it('reads "LiveCues NanoEditor"', () => {
    render(
      <h1>
        <Lockup />
      </h1>,
    );
    expect(screen.getByRole('heading', { name: 'LiveCues NanoEditor' })).toBeInTheDocument();
  });
});
