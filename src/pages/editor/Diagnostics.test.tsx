import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { issueUrl, NEW_ISSUE_URL } from './problemReport';
import { open } from './testing.fixtures';

afterEach(() => vi.restoreAllMocks());

/** Catches what the editor downloads. */
function downloads() {
  let blob: Blob | undefined;
  const files: { name: string; blob: Blob }[] = [];
  URL.createObjectURL = (b) => ((blob = b as Blob), 'blob:x');
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({ name: this.download, blob: blob! });
  });
  return files;
}

async function editor() {
  const opened = await open('Amp');
  // userEvent.setup has put its own clipboard on navigator.
  const clipboard = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  const tab = vi.spyOn(window, 'open').mockReturnValue(null);
  const choose = async (name: string) => {
    await opened.user.click(screen.getByRole('button', { name: 'Menu' }));
    await opened.user.click(await screen.findByRole('menuitem', { name }));
  };
  return { ...opened, clipboard, tab, choose };
}

describe('issueUrl', () => {
  const body = (url: string) => new URL(url).searchParams.get('body')!;

  it('prefills the title and body of a new issue', () => {
    const url = issueUrl({ version: '1.2.3', firmware: '2.3.0', browser: 'Chrome/140' });
    expect(url.startsWith(`${NEW_ISSUE_URL}?`)).toBe(true);
    expect(new URL(url).searchParams.get('title')).toBe('Problem report: version 1.2.3');
    expect(body(url)).toContain('App version: 1.2.3');
    expect(body(url)).toContain('Firmware: 2.3.0');
    expect(body(url)).toContain('Browser: Chrome/140');
    expect(body(url)).toContain('Steps');
    expect(body(url)).toContain('Paste the log below');
  });

  it('says when the firmware is not known', () => {
    expect(body(issueUrl({ version: '1', firmware: null, browser: 'x' }))).toContain(
      'Firmware: unknown',
    );
  });

  it('stays under 2 KB whatever the browser and the pedal call themselves', () => {
    const long = '€ &%'.repeat(5000);
    const url = issueUrl({ version: '10.20.30', firmware: long, browser: long });
    expect(url.length).toBeLessThan(2048);
  });
});

describe('Copy log', () => {
  it('copies the log to the clipboard', async () => {
    const files = downloads();
    const { session, clipboard, choose } = await editor();
    await choose('Copy log');
    expect(await screen.findByText('Log copied')).toBeInTheDocument();
    expect(clipboard).toHaveBeenCalledWith(session.log.export());
    expect(files).toEqual([]);
  });

  it('downloads nanoeditor-log.txt when the clipboard cannot be written', async () => {
    const files = downloads();
    const { session, clipboard, choose } = await editor();
    clipboard.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    await choose('Copy log');
    expect(await screen.findByText('Log downloaded')).toBeInTheDocument();
    expect(files.map((file) => file.name)).toEqual(['nanoeditor-log.txt']);
    expect(await files[0]!.blob.text()).toBe(session.log.export());
  });
});

describe('Report a problem', () => {
  const dialog = () => screen.findByRole('dialog', { name: 'Report a problem' });

  it('shows the log and sends nothing by itself', async () => {
    const { clipboard, tab, choose } = await editor();
    await choose('Report a problem');
    const box = within(await dialog());
    expect(box.getByRole('region', { name: 'Log' })).toHaveTextContent('DeviceInfoRequest');
    expect(box.getByText(/Preset and Capture names/)).toBeInTheDocument();
    expect(clipboard).not.toHaveBeenCalled();
    expect(tab).not.toHaveBeenCalled();
  });

  it('copies the log shown and opens a new issue that holds none of it', async () => {
    const { user, clipboard, tab, choose } = await editor();
    await choose('Report a problem');
    const box = within(await dialog());
    const shown = box.getByRole('region', { name: 'Log' }).textContent;
    await user.click(box.getByRole('button', { name: 'Copy log and open GitHub' }));
    await waitFor(() => expect(tab).toHaveBeenCalled());
    expect(clipboard).toHaveBeenCalledWith(shown);
    const [url, target, features] = tab.mock.calls[0]!;
    expect([target, features]).toEqual(['_blank', 'noopener,noreferrer']);
    const sent = new URL(String(url)).searchParams.get('body')!;
    expect(sent).toContain('Firmware: 2.3.0');
    expect(sent).toContain(`Browser: ${navigator.userAgent}`);
    expect(sent).not.toMatch(/DeviceInfoRequest|"hex"|Glass Clean/);
    expect(await box.findByRole('status')).toHaveTextContent('Log copied');
    // For when the browser blocked the tab.
    expect(box.getByRole('link', { name: /new issue/ })).toHaveAttribute('href', url);
  });

  it('downloads the log instead when the clipboard cannot be written', async () => {
    const files = downloads();
    const { user, clipboard, tab, choose } = await editor();
    clipboard.mockRejectedValue(new Error('denied'));
    await choose('Report a problem');
    const box = within(await dialog());
    await user.click(box.getByRole('button', { name: 'Copy log and open GitHub' }));
    expect(await box.findByRole('status')).toHaveTextContent('nanoeditor-log.txt');
    expect(files.map((file) => file.name)).toEqual(['nanoeditor-log.txt']);
    expect(tab).toHaveBeenCalled();
  });

  it('still names the firmware after the connection is gone', async () => {
    const { session, user, tab, choose } = await editor();
    act(() => session.disconnect());
    await choose('Report a problem');
    const box = within(await dialog());
    await user.click(box.getByRole('button', { name: 'Copy log and open GitHub' }));
    await waitFor(() => expect(tab).toHaveBeenCalled());
    expect(new URL(String(tab.mock.calls[0]![0])).searchParams.get('body')).toContain(
      'Firmware: 2.3.0',
    );
  });
});
