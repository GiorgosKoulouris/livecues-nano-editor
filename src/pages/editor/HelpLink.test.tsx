/** The editor's Help links open the section for what is on screen. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { DemoDevice } from '../../demo/device';
import { Session } from '../../session';
import { HelpPage } from '../help/HelpPage';
import { EditorPage } from './EditorPage';
import { open } from './testing.fixtures';

const sessions: Session[] = [];
afterEach(() => sessions.splice(0).forEach((session) => session.disconnect()));

/** The anchor both Help links go to, which the help page must have. */
function linked(): string {
  const hrefs = screen.getAllByRole('link', { name: 'Help' }).map((a) => a.getAttribute('href')!);
  expect(hrefs).toHaveLength(2);
  expect(new Set(hrefs).size).toBe(1);
  const [path, anchor] = hrefs[0]!.split('#');
  expect(path).toBe('/help/');
  const help = render(<HelpPage />);
  expect(help.container.querySelector(`section#${anchor}`)).not.toBeNull();
  help.unmount();
  return anchor!;
}

describe('the Help link', () => {
  it('opens Getting started before a connection', () => {
    const session = new Session(new DemoDevice());
    render(<EditorPage session={session} demo supported onTryDemo={() => {}} />);
    expect(linked()).toBe('getting-started');
  });

  it('opens Troubleshooting after a connection fails', async () => {
    const device = new DemoDevice();
    device.connect = () => Promise.reject(new Error('no pedal'));
    const session = new Session(device);
    sessions.push(session);
    render(<EditorPage session={session} demo supported onTryDemo={() => {}} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Connect' }));
    await screen.findByRole('alert');
    expect(linked()).toBe('troubleshooting');
  });

  it('opens the Signal Chain section while a stage is edited', async () => {
    await open('Amp');
    expect(linked()).toBe('signal-chain');
  });

  it.each(['Tuner', 'Tempo'])('opens Tuner and Tempo while the %s is open', async (key) => {
    const { user } = await open('Amp');
    await user.click(screen.getByRole('button', { name: key }));
    await screen.findByRole('region', { name: key });
    expect(linked()).toBe('tuner-and-tempo');
  });
});
