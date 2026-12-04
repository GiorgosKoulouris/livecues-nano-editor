import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LandingPage } from './LandingPage';

const link = (name: string) => screen.getByRole('link', { name });

describe('LandingPage', () => {
  it('opens the editor or the Demo Device', () => {
    render(<LandingPage supported />);
    expect(link('Open Editor')).toHaveAttribute('href', '/editor/');
    expect(link('Try the Demo')).toHaveAttribute('href', '/editor/?demo');
  });

  it('explains itself instead of opening the editor without Web Bluetooth', () => {
    render(<LandingPage supported={false} />);
    expect(screen.queryByRole('link', { name: 'Open Editor' })).not.toBeInTheDocument();
    expect(screen.getByText(/Chrome or Edge on a desktop computer/)).toBeInTheDocument();
    expect(link('Try the Demo')).toHaveAttribute('href', '/editor/?demo');
  });

  it('warns, informs and disclaims', () => {
    render(<LandingPage supported />);
    expect(screen.getByText('Back up your presets in Cortex Cloud first.')).toBeInTheDocument();
    expect(screen.getByText(/Experimental Actions/)).toBeInTheDocument();
    expect(screen.getByText(/your data is not collected/i)).toBeInTheDocument();
    expect(
      screen.getByText('Unofficial. Not affiliated with or endorsed by Neural DSP.'),
    ).toBeInTheDocument();
  });

  it('links to the credited projects, their notices and the other LiveCues apps', () => {
    render(<LandingPage supported />);
    expect(link('choldy')).toHaveAttribute(
      'href',
      'https://github.com/choldy/nano-cortex-web-editor',
    );
    expect(link('DrD85')).toHaveAttribute('href', 'https://github.com/DrD85/nano-cortex-editor');
    expect(link('AJs-Creations')).toHaveAttribute(
      'href',
      'https://github.com/AJs-Creations/nano-cortex-editor',
    );
    expect(link('Third-party notices')).toHaveAttribute('href', '/THIRD_PARTY_NOTICES.md');
    for (const app of ['VideoCues', 'ReaperRemote', 'LightCues']) {
      expect(link(app).getAttribute('href')).toMatch(/^https:\/\//);
    }
  });
});
