import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { withExperimental } from '../editor/experimental.fixtures';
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

  it('says nothing of Experimental Actions while there are none', () => {
    const { container } = render(<LandingPage situation="ready" />);
    expect(container).not.toHaveTextContent(/experimental|beta/i);
  });

  it('warns, informs and disclaims', () => {
    render(<LandingPage situation="ready" />);
    expect(screen.getByText('Back up your presets in Cortex Cloud first.')).toBeInTheDocument();
    expect(screen.getByText(/your data is not collected/i)).toBeInTheDocument();
    expect(
      screen.getByText('Unofficial. Not affiliated with or endorsed by Neural DSP.'),
    ).toBeInTheDocument();
  });

  const external = (name: string) => link(`${name} (opens in a new tab)`);

  it('says what the credited people contributed', () => {
    render(<LandingPage situation="ready" />);
    expect(external('choldy').closest('p')).toHaveTextContent(
      /^The Bluetooth protocol comes from community work by choldy.*, DrD85.* and AJs-Creations.*\.$/,
    );
    expect(external('choldy')).toHaveAttribute(
      'href',
      'https://github.com/choldy/nano-cortex-web-editor',
    );
    expect(external('DrD85')).toHaveAttribute(
      'href',
      'https://github.com/DrD85/nano-cortex-editor',
    );
    expect(external('AJs-Creations')).toHaveAttribute(
      'href',
      'https://github.com/AJs-Creations/nano-cortex-editor',
    );
  });

  it('leads to the source, the licence and the issues from a footer outside main', () => {
    render(<LandingPage situation="ready" />);
    const footer = screen.getByRole('contentinfo');
    expect(screen.getByRole('main')).not.toContainElement(footer);
    const repository = 'https://github.com/GiorgosKoulouris/livecues-nano-editor';
    for (const [name, href] of [
      ['Source code', repository],
      ['MIT licence', `${repository}/blob/main/LICENSE`],
      ['Report an issue', `${repository}/issues`],
    ] as const) {
      expect(external(name)).toHaveAttribute('href', href);
      expect(footer).toContainElement(external(name));
    }
  });

  it('opens other sites in a new tab and says so, and keeps its own in this one', () => {
    render(<LandingPage situation="ready" />);
    for (const anchor of screen.getAllByRole('link')) {
      const away = anchor.getAttribute('href')!.startsWith('https://');
      expect(anchor.getAttribute('target')).toBe(away ? '_blank' : null);
      expect(/\(opens in a new tab\)$/.test(anchor.textContent)).toBe(away);
      // The drawn mark for those who see the page.
      expect(anchor.querySelector('svg') !== null).toBe(away);
    }
    expect(link('Third-party notices')).toHaveAttribute('href', '/THIRD_PARTY_NOTICES.md');
    for (const app of ['VideoCues', 'ReaperRemote', 'LightCues']) {
      expect(external(app).getAttribute('href')).toMatch(/^https:\/\//);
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
    const resize = stubWindow(1195, {});
    render(<Landing />);
    expect(screen.getByText('Screen too narrow')).toBeInTheDocument();

    resize(1196);
    expect(link('Open Editor')).toBeInTheDocument();
  });

  it('says the browser is unsupported on a wide screen without Web Bluetooth', () => {
    stubWindow(1280, undefined);
    render(<Landing />);
    expect(screen.getByText('Unsupported browser')).toBeInTheDocument();
  });
});

describe('LandingPage while actions are experimental', () => {
  withExperimental('swap');

  it('notes the Experimental Actions below the keys, linked to their Help section', () => {
    render(<LandingPage situation="ready" />);
    const note = screen.getByText(/in beta, still under development/);
    expect(link('Open Editor').compareDocumentPosition(note)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(link('About Experimental Actions')).toHaveAttribute('href', '/help/#experimental');
  });
});
