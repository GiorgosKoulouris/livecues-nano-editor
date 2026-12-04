import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EditorPage } from './editor/EditorPage';
import { HelpPage } from './help/HelpPage';
import { LandingPage } from './landing/LandingPage';

describe('placeholder pages', () => {
  it('shows the name and tagline on the landing page', () => {
    render(<LandingPage />);
    expect(screen.getByRole('heading', { name: 'LiveCues NanoEditor' })).toBeInTheDocument();
    expect(
      screen.getByText('An unofficial editor for the Neural DSP Nano Cortex'),
    ).toBeInTheDocument();
  });

  it('headlines the editor page', () => {
    render(<EditorPage />);
    expect(screen.getByRole('heading', { name: 'Editor' })).toBeInTheDocument();
  });

  it('headlines the help page', () => {
    render(<HelpPage />);
    expect(screen.getByRole('heading', { name: 'Help' })).toBeInTheDocument();
  });
});
