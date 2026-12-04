import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAmpKnob, setGateEnabled, type AmpKnob } from '../../codec';
import { parseFrame } from '../../codec/frame';
import { MessageType as T } from '../../codec/messageTypes';
import { RECORDED_WRITES } from '../../codec/recorded.fixtures';
import { sentValue, toHex } from '../../codec/testing.fixtures';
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

async function open(stage: 'Gate' | 'Capture' | 'Amp', options?: DemoOptions) {
  const pedal = new DemoDevice(options);
  const write = vi.spyOn(pedal, 'write');
  const session = new Session(pedal);
  sessions.push(session);
  render(<EditorPage session={session} demo supported onTryDemo={() => {}} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Connect' }));
  const chain = within(await screen.findByRole('list', { name: 'Signal Chain' }));
  await user.click(chain.getByRole('button', { name: new RegExp(`^${stage}`) }));
  write.mockClear();
  const writes = () =>
    write.mock.calls
      .map(([frame]) => frame)
      .filter((frame) => !READS.includes(parseFrame(frame).type));
  /** The frames written so far that change a setting, as hex. */
  const sent = () => writes().map(toHex);
  return { pedal, session, user, write, writes, sent, chain };
}

const knob = (name: string) => screen.getByRole('slider', { name });
const shows = (name: string, text: string) =>
  expect(knob(name)).toHaveAttribute('aria-valuetext', text);

/** Types an exact value into a knob's field. */
async function type(user: ReturnType<typeof userEvent.setup>, name: string, value: string) {
  await user.dblClick(knob(name));
  await user.keyboard(`${value}{Enter}`);
}

const reported = (session: Session) =>
  vi.waitFor(() => expect(session.store.getState().unreportedEdit).toBe(false), { timeout: 3000 });

describe('Amp', () => {
  it('has the five knobs, reading 0 to 10', async () => {
    await open('Amp');
    expect(screen.getAllByRole('slider')).toHaveLength(5);
    for (const name of ['Gain', 'Bass', 'Mid', 'Treble', 'Level']) {
      expect(knob(name)).toHaveAttribute('aria-valuemax', '255');
    }
  });

  it('sends the recorded frame for Gain, and marks Unsaved Changes', async () => {
    const { user, sent } = await open('Amp');
    // Raw 150.
    await type(user, 'Gain', '5.88');
    await vi.waitFor(() => expect(sent()).toEqual([RECORDED_WRITES['Amp gain = 150']]));
    shows('Gain', '5.9');
    expect(await screen.findByRole('button', { name: /Unsaved Changes/ })).toBeInTheDocument();
  });

  it.each([
    ['Bass', 'bass'],
    ['Mid', 'mid'],
    ['Treble', 'treble'],
    ['Level', 'level'],
  ] as [string, AmpKnob][])('sends %s as its own control', async (name, control) => {
    const { sent } = await open('Amp');
    fireEvent.keyDown(knob(name), { key: 'End' });
    await vi.waitFor(() => expect(sent()).toEqual([toHex(setAmpKnob(control, 255))]));
    shows(name, '10.0');
  });

  it('follows a knob turned on the pedal', async () => {
    const { pedal } = await open('Amp');
    act(() => pedal.turnKnob(0, 255));
    await vi.waitFor(() => shows('Gain', '10.0'));
  });

  it('keeps the value the user set while the pedal has yet to report it', async () => {
    const { session } = await open('Amp');
    fireEvent.keyDown(knob('Gain'), { key: 'End' });
    shows('Gain', '10.0');
    fireEvent.keyDown(knob('Gain'), { key: 'ArrowDown' });
    expect(knob('Gain')).toHaveAttribute('aria-valuenow', '254');
    await reported(session);
    expect(knob('Gain')).toHaveAttribute('aria-valuenow', '254');
  });

  it('guards a Preset change made before the pedal reports the edit', async () => {
    const { session, writes } = await open('Amp');
    const row = screen.getByRole('button', { name: /02 Edge of Breakup/ });
    // Nothing can arrive from the pedal between these two.
    fireEvent.keyDown(knob('Gain'), { key: 'ArrowUp' });
    fireEvent.click(row);
    expect(screen.getByRole('dialog', { name: 'Unsaved Changes' })).toBeInTheDocument();
    expect(session.store.getState().loadingPreset).toBeNull();
    // The edit alone: the Preset was not asked for.
    expect(writes()).toHaveLength(1);
  });

  it('takes no edits while another Preset loads', async () => {
    const { session } = await open('Amp');
    fireEvent.click(screen.getByRole('button', { name: /02 Edge of Breakup/ }));
    expect(knob('Gain')).toHaveAttribute('aria-disabled', 'true');
    await vi.waitFor(() => expect(session.store.getState().loadingPreset).toBeNull(), {
      timeout: 3000,
    });
    expect(knob('Gain')).not.toHaveAttribute('aria-disabled');
  });
});

describe('Gate', () => {
  const gate = () => screen.getByRole('switch', { name: 'Gate' });

  it('switches on with the recorded frame, shown at once, and off again', async () => {
    const { user, sent, chain } = await open('Gate');
    expect(gate()).not.toBeChecked();
    expect(gate()).toHaveAttribute('data-variant', 'sunk');
    await user.click(gate());
    expect(gate()).toBeChecked();
    expect(gate()).toHaveAttribute('data-variant', 'lit');
    expect(chain.getByRole('button', { name: /^Gate/ })).toHaveTextContent('On');
    await vi.waitFor(() => expect(sent()).toEqual([RECORDED_WRITES['Gate ON']]));
    await user.click(gate());
    expect(gate()).not.toBeChecked();
    await vi.waitFor(() => expect(sent().at(-1)).toBe(toHex(setGateEnabled(false))));
  });

  it('encodes Reduction for firmware 2.2.1', async () => {
    const { user, sent, session } = await open('Gate', { firmware: '2.2.1' });
    await type(user, 'Reduction', '70');
    await vi.waitFor(() => expect(sent()).toEqual([RECORDED_WRITES['Gate reduction 70%']]));
    await reported(session);
    shows('Reduction', '70 %');
  });

  it('encodes Reduction for firmware 2.3.0', async () => {
    const { user, writes, session } = await open('Gate', { firmware: '2.3.0' });
    await type(user, 'Reduction', '70');
    await vi.waitFor(() => expect(writes()).toHaveLength(1));
    // 70 % of 255.
    expect(sentValue(T.Value, writes()[0]!)).toMatchObject({ control: 11, value: 179 });
    await reported(session);
    shows('Reduction', '70 %');
  });

  it('follows the pedal', async () => {
    const { pedal } = await open('Gate');
    act(() => pedal.switchStage('gate', true));
    await vi.waitFor(() => expect(gate()).toBeChecked());
    // Raw 255 is 100 % on 2.3.
    act(() => pedal.turnKnob(11, 255));
    await vi.waitFor(() => shows('Reduction', '100 %'));
  });
});

describe('Capture', () => {
  const choice = () => screen.getByRole('combobox', { name: 'Capture Slot' });
  const bypass = () => screen.getByRole('button', { name: 'Bypass' });

  async function choose(user: ReturnType<typeof userEvent.setup>, option: RegExp) {
    choice().focus();
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('option', { name: option }));
  }

  it('offers the 25 Capture Slots in 5 banks, and sends the recorded frame', async () => {
    const { user, sent } = await open('Capture');
    choice().focus();
    await user.keyboard('{Enter}');
    for (let bank = 1; bank <= 5; bank++) {
      const group = screen.getByRole('group', { name: `Bank ${bank}` });
      expect(within(group).getAllByRole('option')).toHaveLength(5);
    }
    await user.click(screen.getByRole('option', { name: /^25 / }));
    await vi.waitFor(() => expect(sent()).toEqual([RECORDED_WRITES['08C0 capture change 25']]));
    expect(choice()).toHaveTextContent(/^25 /);
  });

  it('bypasses, and brings back the Capture Slot that was there', async () => {
    const { user, sent, session } = await open('Capture');
    await choose(user, /^7 /);
    await reported(session);
    expect(bypass()).toHaveAttribute('aria-pressed', 'false');
    await user.click(bypass());
    expect(bypass()).toHaveAttribute('aria-pressed', 'true');
    expect(choice()).toHaveTextContent('Bypassed');
    await vi.waitFor(() => expect(sent().at(-1)).toBe('08 C0 18 01 20 00 1C 00 00 00'));
    await reported(session);
    await user.click(bypass());
    await reported(session);
    expect(choice()).toHaveTextContent(/^7 /);
  });

  it('sends the recorded frame for Capture Volume, on a bipolar knob', async () => {
    const { user, sent, session } = await open('Capture');
    expect(knob('Capture Volume')).toHaveAttribute('aria-valuemin', '-24');
    expect(knob('Capture Volume')).toHaveAttribute('aria-valuemax', '12');
    await type(user, 'Capture Volume', '-3');
    await vi.waitFor(() => expect(sent()).toEqual([RECORDED_WRITES['Capture volume -3.0 dB']]));
    await reported(session);
    shows('Capture Volume', '-3.0 dB');
  });

  it('shows the half decibel that was set, not the pedal’s nearest step', async () => {
    const { user, session } = await open('Capture');
    await type(user, 'Capture Volume', '-0.5');
    await reported(session);
    shows('Capture Volume', '-0.5 dB');
  });

  it('follows Capture Volume turned on the pedal', async () => {
    const { pedal } = await open('Capture');
    act(() => pedal.turnKnob(10, 255));
    await vi.waitFor(() => shows('Capture Volume', '12.0 dB'));
  });
});
