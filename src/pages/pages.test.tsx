import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DemoDevice } from '../demo/device';
import { Session } from '../session';
import { EditorPage } from './editor/EditorPage';
import { HelpPage } from './help/HelpPage';
import { LandingPage } from './landing/LandingPage';

describe('pages', () => {
  it('shows the name and tagline on the landing page', () => {
    render(<LandingPage situation="ready" />);
    expect(screen.getByRole('heading', { name: 'LiveCues NanoEditor' })).toBeInTheDocument();
    expect(
      screen.getByText('An unofficial editor for the Neural DSP Nano Cortex'),
    ).toBeInTheDocument();
  });

  it('headlines the editor page', () => {
    const session = new Session(new DemoDevice());
    render(<EditorPage session={session} demo supported onTryDemo={() => {}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Editor' })).toBeInTheDocument();
  });

  it('headlines the help page', () => {
    render(<HelpPage />);
    expect(screen.getByRole('heading', { name: 'Help' })).toBeInTheDocument();
  });

  it.each([
    ['landing', () => <LandingPage situation="ready" />],
    [
      'editor',
      () => (
        <EditorPage session={new Session(new DemoDevice())} demo supported onTryDemo={() => {}} />
      ),
    ],
    ['help', () => <HelpPage />],
  ])('shows the version in the footer of the %s page', (_name, page) => {
    render(page());
    expect(screen.getByRole('contentinfo')).toHaveTextContent(`Version ${__APP_VERSION__}`);
  });
});
