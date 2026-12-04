import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Landing, LandingPage } from './LandingPage';

const link = (name: string) => screen.getByRole('link', { name });

describe('LandingPage', () => {
  it('opens the editor or the Demo Device', () => {
    render(<LandingPage situation="ready" />);
    expect(link('Open Editor')).toHaveAttribute('href', '/editor/');
    expect(link('Try the Demo')).toHaveAttribute('href', '/editor/?demo');
  });

  it('has a lockup that is not a link', () => {
    render(<LandingPage situation="ready" />);
    expect(screen.getByRole('heading', { name: 'LiveCues NanoEditor' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'LiveCues NanoEditor' })).not.toBeInTheDocument();
  });

  it('says what the editor does', () => {
    render(<LandingPage situation="ready" />);
    expect(
      screen.getByText(/Edit the whole Signal Chain and see all 64 Presets/),
    ).toBeInTheDocument();
  });

  it.each(['ready', 'unsupported', 'narrow'] as const)(
    'shows no screenshot when %s',
    (situation) => {
      render(<LandingPage situation={situation} />);
      expect(screen.queryByRole('img', { name: /editor/ })).not.toBeInTheDocument();
    },
  );

  it('explains itself instead of opening the editor without Web Bluetooth', () => {
    render(<LandingPage situation="unsupported" />);
    expect(screen.queryByRole('link', { name: 'Open Editor' })).not.toBeInTheDocument();
    expect(screen.getByText('Unsupported browser')).toBeInTheDocument();
    const notice = screen.getByText(/Chrome or Edge on a desktop computer/);
    expect(notice).not.toHaveTextContent(/Demo|your/);
    expect(link('Try the Demo')).toHaveAttribute('href', '/editor/?demo');
  });

  it('asks for a computer, with its address and no way into the editor, when narrow', () => {
    render(<LandingPage situation="narrow" />);
    expect(screen.queryByRole('link', { name: 'Open Editor' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Try the Demo' })).not.toBeInTheDocument();
    expect(screen.getByText('Screen too narrow')).toBeInTheDocument();
    const notice = screen.getByText(/Open this page on a computer/);
    expect(notice).not.toHaveTextContent(/Demo|your/);
    expect(screen.getByText(`${window.location.origin}/`)).toBeInTheDocument();
  });

  it('lists what you need before connecting, and notes that the Demo needs no pedal', () => {
    render(<LandingPage situation="ready" />);
    expect(screen.getByRole('heading', { name: 'Prerequisites' })).toBeInTheDocument();
    const needs = screen.getByRole('list', { name: 'Prerequisites' });
    expect(needs).toHaveTextContent(/Chrome or Edge on a desktop computer/);
    expect(needs).toHaveTextContent(/Bluetooth/);
    expect(needs).toHaveTextContent(/Nano Cortex with firmware 2\.2\.1 or 2\.3\.x/);
    expect(needs).toHaveTextContent(/Cortex Cloud disconnected/);
    // Directly under its key.
    expect(link('Try the Demo').nextElementSibling).toHaveTextContent('No pedal needed');
  });

  it('gives the backup advice in one line, ahead of the keys', () => {
    render(<LandingPage situation="ready" />);
    const warning = screen.getByText('Back up your presets in Cortex Cloud first.');
    expect(warning.compareDocumentPosition(link('Open Editor'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(screen.queryByText(/Snapshot/)).not.toBeInTheDocument();
  });

  it.each(['unsupported', 'narrow'] as const)(
    'neither lists what connecting needs nor warns to back up when %s',
    (situation) => {
      render(<LandingPage situation={situation} />);
      expect(screen.queryByRole('heading', { name: 'Prerequisites' })).not.toBeInTheDocument();
      expect(screen.queryByText(/Back up your presets/)).not.toBeInTheDocument();
      expect(screen.queryByText('No pedal needed') !== null).toBe(situation === 'unsupported');
    },
  );

  it.each(['ready', 'unsupported', 'narrow'] as const)(
    'links to Help by the start and in the footer when %s',
    (situation) => {
      render(<LandingPage situation={situation} />);
      const links = screen.getAllByRole('link', { name: 'Help' });
      expect(links).toHaveLength(2);
      for (const help of links) {
        expect(help).toHaveAttribute('href', '/help/');
        expect(help).not.toHaveAttribute('target');
      }
      expect(links[1]!.closest('footer')).not.toBeNull();
    },
  );

  it('notes the Experimental Actions below the keys, linked to their Help section', () => {
    render(<LandingPage situation="ready" />);
    const note = screen.getByText(/in beta, still under development/);
    expect(link('Open Editor').compareDocumentPosition(note)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(link('About Experimental Actions')).toHaveAttribute('href', '/help/#experimental');
  });

  it('warns, informs and disclaims', () => {
    render(<LandingPage situation="ready" />);
    expect(screen.getByText('Back up your presets in Cortex Cloud first.')).toBeInTheDocument();
    expect(screen.getByText(/your data is not collected/i)).toBeInTheDocument();
    expect(
      screen.getByText('Unofficial. Not affiliated with or endorsed by Neural DSP.'),
    ).toBeInTheDocument();
  });

  it('links to the credited projects, their notices and the other LiveCues apps', () => {
    render(<LandingPage situation="ready" />);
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

describe('Landing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** jsdom has no media queries: this one answers for a width the test sets. */
  function stubWindow(initial: number, bluetooth: object | undefined) {
    let width = initial;
    const listeners = new Set<() => void>();
    vi.stubGlobal('navigator', { bluetooth });
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        return width >= Number(/\d+/.exec(query)![0]);
      },
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    }));
    return (next: number) =>
      act(() => {
        width = next;
        listeners.forEach((listener) => listener());
      });
  }

  it('follows the width of the window', () => {
    const resize = stubWindow(1147, {});
    render(<Landing />);
    expect(screen.getByText('Screen too narrow')).toBeInTheDocument();

    resize(1148);
    expect(link('Open Editor')).toBeInTheDocument();
  });

  it('says the browser is unsupported on a wide screen without Web Bluetooth', () => {
    stubWindow(1280, undefined);
    render(<Landing />);
    expect(screen.getByText('Unsupported browser')).toBeInTheDocument();
  });
});
