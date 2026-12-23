import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { withExperimental } from '../editor/experimental.fixtures';
import { HelpPage } from './HelpPage';

/** Spec §11, in order. The editor and others link to these, so they do not change. */
const ANCHORS = [
  'getting-started',
  'signal-chain',
  'knobs',
  'presets',
  'files-and-snapshots',
  'tuner-and-tempo',
  'troubleshooting',
  'credits',
];

describe('help page', () => {
  it('has a section under each stable anchor, in the order of the spec', () => {
    const { container } = render(<HelpPage />);
    const sections = [...container.querySelectorAll('section')];
    expect(sections.map((section) => section.id)).toEqual(ANCHORS);
  });

  it('has an index that links to every section by its heading', () => {
    const { container } = render(<HelpPage />);
    const index = within(screen.getByRole('navigation', { name: 'Sections' }));
    const links = index.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(ANCHORS.map((a) => `#${a}`));
    for (const link of links) {
      const section = container.querySelector(link.getAttribute('href')!)!;
      expect(section.querySelector('h2')).toHaveTextContent(link.textContent!);
    }
  });

  it('leads home from the lockup, in the same tab', () => {
    render(<HelpPage />);
    const home = screen.getByRole('link', { name: 'LiveCues NanoEditor' });
    expect(home).toHaveAttribute('href', '/');
    expect(home).not.toHaveAttribute('target');
  });

  it('leaves out Experimental Actions while there are none', () => {
    const { container } = render(<HelpPage />);
    expect(container).not.toHaveTextContent(/experimental/i);
  });

  it('credits the community sources, their MIT licences and the OFL of IBM Plex', () => {
    const { container } = render(<HelpPage />);
    const credits = container.querySelector<HTMLElement>('#credits')!;
    for (const owner of ['DrD85', 'AJs-Creations', 'choldy']) {
      expect(credits).toHaveTextContent(owner);
    }
    expect(credits).toHaveTextContent('MIT');
    expect(credits).toHaveTextContent(/IBM Plex.*SIL Open Font License/);
    const hrefs = within(credits)
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('/THIRD_PARTY_NOTICES.md');
    expect(hrefs).toContain('/fonts/OFL.txt');
  });
});

describe('help page while actions are experimental', () => {
  withExperimental('swap', 'snapshotRestore');

  it('has their section before Troubleshooting, and lists them', () => {
    const { container } = render(<HelpPage />);
    const section = container.querySelector<HTMLElement>('#experimental')!;
    expect(section.nextElementSibling).toHaveAttribute('id', 'troubleshooting');
    expect(screen.getByRole('link', { name: 'Experimental Actions' })).toHaveAttribute(
      'href',
      '#experimental',
    );
    const items = within(section).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['Swap', 'Snapshot restore']);
  });

  it('says they are in beta, with the risk and the backup advice', () => {
    const { container } = render(<HelpPage />);
    const section = container.querySelector('#experimental');
    expect(section).toHaveTextContent(/in beta, still under development/);
    expect(section).toHaveTextContent(/change or lose Presets/);
    expect(section).toHaveTextContent(/Back up your Presets in Cortex Cloud first/);
  });
});
