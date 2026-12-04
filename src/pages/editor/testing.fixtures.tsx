/** The editor connected to a Demo Device, with a stage selected. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, vi } from 'vitest';
import { parseFrame } from '../../codec/frame';
import { MessageType as T } from '../../codec/messageTypes';
import { toHex } from '../../codec/testing.fixtures';
import { DemoDevice, type DemoOptions } from '../../demo/device';
import { Session } from '../../session';
import { EditorPage } from './EditorPage';

/** What the session sends by itself, in its own time. */
const READS: readonly number[] = [
  T.StateRequest,
  T.DeviceInfoRequest,
  T.KeepAliveRequest,
  T.RetrieveLibraryContentRequest,
  T.CabSettingsRequest,
  T.FxParameterReadRequest,
];

const sessions: Session[] = [];
beforeEach(() => localStorage.clear());
afterEach(() => sessions.splice(0).forEach((session) => session.disconnect()));

export async function open(
  stage: 'Gate' | 'Capture' | 'Amp' | 'Cab/IR' | `${'Pre' | 'Post'} FX ${number}`,
  options?: DemoOptions,
  /** What happens to the pedal before the editor connects to it. */
  before?: (pedal: DemoDevice) => void,
) {
  const pedal = new DemoDevice(options);
  before?.(pedal);
  const write = vi.spyOn(pedal, 'write');
  const session = new Session(pedal);
  sessions.push(session);
  render(<EditorPage session={session} demo supported onTryDemo={() => {}} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Connect' }));
  const chain = within(await screen.findByRole('list', { name: 'Signal Chain' }));
  // An FX Block's key starts with its Category.
  const name = new RegExp(stage.includes('FX') ? stage : `^${stage}`);
  await user.click(chain.getByRole('button', { name }));
  write.mockClear();
  const writes = () =>
    write.mock.calls
      .map(([frame]) => frame)
      .filter((frame) => !READS.includes(parseFrame(frame).type));
  /** The frames written so far that change a setting, as hex. */
  const sent = () => writes().map(toHex);
  return { pedal, session, user, write, writes, sent, chain };
}
