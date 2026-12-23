import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  loadCabSlot,
  selectCabSlot,
  selectCaptureSlot,
  setAmpKnob,
  setCabHighPass,
  setCabLevel,
  setCabLowPass,
  setGateEnabled,
  type AmpKnob,
} from '../../codec';
import { parseFrame } from '../../codec/frame';
import { MessageType as T } from '../../codec/messageTypes';
import { RECORDED_WRITES } from '../../codec/recorded.fixtures';
import { sentValue, toHex } from '../../codec/testing.fixtures';
import { DEMO_DATA } from '../../demo/data';
import type { DemoOptions } from '../../demo/device';
import type { Session } from '../../session';
import { open } from './testing.fixtures';

const knob = (name: string) => screen.getByRole('slider', { name });
const shows = (name: string, text: string) =>
  expect(knob(name)).toHaveAttribute('aria-valuetext', text);

/** Types an exact value into a knob's field. */
async function type(user: ReturnType<typeof userEvent.setup>, name: string, value: string) {
  await user.dblClick(knob(name));
  await user.keyboard(`${value}{Enter}`);
}

/** Waits for the state dump that follows the user's last action. */
async function reported(session: Session) {
  const answered = () => {
    const entries = session.log.entries();
    const action = entries.findLastIndex((e) => 'name' in e && e.name === 'action');
    return entries.findLastIndex((e) => 'type' in e && e.type === 'StateResponse') > action;
  };
  await act(() => vi.waitFor(() => expect(answered()).toBe(true), { timeout: 3000 }));
}

describe('Amp', () => {
  it('tabs Gain, Bass, Mid, Treble, Level, and names only the Tone group', async () => {
    const { user } = await open('Amp');
    screen.getByRole('group', { name: 'Tone' });
    expect(screen.getAllByRole('group')).toHaveLength(1);
    knob('Gain').focus();
    for (const name of ['Bass', 'Mid', 'Treble', 'Level']) {
      await user.tab();
      expect(knob(name)).toHaveFocus();
    }
  });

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

  it('takes no edits while another Preset loads', async () => {
    const { session } = await open('Amp');
    fireEvent.click(screen.getByRole('button', { name: /^02 Edge of Breakup/ }));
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
  const key = () => screen.getByRole('button', { name: /^Capture Slot/ });
  const panelBypass = () => screen.getByRole('button', { name: 'Bypass' });
  const modal = () => screen.getByRole('dialog', { name: 'Capture Slot' });
  const slot = (name: RegExp) => within(modal()).getByRole('button', { name });
  type User = ReturnType<typeof userEvent.setup>;

  async function openModal(user: User) {
    await user.click(key());
    return modal();
  }

  it('offers the 25 Capture Slots in 5 banks, and sends the recorded frame at once', async () => {
    const { user, sent } = await open('Capture');
    await openModal(user);
    for (let bank = 1; bank <= 5; bank++) {
      const group = within(modal()).getByRole('group', { name: `Bank ${bank}` });
      expect(within(group).getAllByRole('button')).toHaveLength(5);
    }
    await user.click(slot(/^25 /));
    await vi.waitFor(() => expect(sent()).toEqual([RECORDED_WRITES['08C0 capture change 25']]));
    // The modal stays open, with the new slot marked.
    expect(slot(/^25 /)).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(modal()).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(key()).toHaveTextContent(/25 /);
    expect(sent()).toHaveLength(1);
  });

  it('puts back the slot that was active on Cancel, and on Esc', async () => {
    const { user, sent, session } = await open('Capture');
    await openModal(user);
    await user.click(slot(/^25 /));
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    await reported(session);
    await user.click(within(modal()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await vi.waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent().at(-1)).toBe(toHex(selectCaptureSlot(7)));
    await reported(session);

    await openModal(user);
    await user.click(slot(/^3 /));
    await vi.waitFor(() => expect(sent()).toHaveLength(3));
    await reported(session);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await vi.waitFor(() => expect(sent()).toHaveLength(4));
    expect(sent().at(-1)).toBe(toHex(selectCaptureSlot(7)));
  });

  it('sends nothing on Cancel when nothing changed', async () => {
    const { user, sent } = await open('Capture');
    await openModal(user);
    await user.click(within(modal()).getByRole('button', { name: 'Cancel' }));
    expect(sent()).toEqual([]);
  });

  it('puts back bypass on Cancel', async () => {
    const { user, sent, session } = await open('Capture');
    await user.click(panelBypass());
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    await reported(session);
    await openModal(user);
    await user.click(slot(/^4 /));
    await vi.waitFor(() => expect(sent()).toHaveLength(2));
    await reported(session);
    await user.click(within(modal()).getByRole('button', { name: 'Cancel' }));
    await vi.waitFor(() => expect(sent()).toHaveLength(3));
    expect(sent().at(-1)).toBe(sent()[0]);
  });

  it('narrows the slots by name', async () => {
    const { user } = await open('Capture');
    await openModal(user);
    await user.type(
      within(modal()).getByRole('textbox', { name: 'Filter slots and Library' }),
      'anima',
    );
    expect(within(modal()).queryByRole('group', { name: 'Bank 1' })).not.toBeInTheDocument();
    expect(within(modal()).getAllByRole('button', { name: /anima/i }).length).toBeGreaterThan(0);
  });

  it('bypasses, and brings back the Capture Slot that was there', async () => {
    const { user, sent, session } = await open('Capture');
    await openModal(user);
    await user.click(slot(/^7 /));
    await user.click(within(modal()).getByRole('button', { name: 'Done' }));
    await reported(session);
    expect(panelBypass()).toHaveAttribute('aria-pressed', 'false');
    await user.click(panelBypass());
    expect(panelBypass()).toHaveAttribute('aria-pressed', 'true');
    expect(key()).toHaveTextContent('Bypassed');
    await vi.waitFor(() => expect(sent().at(-1)).toBe('08 C0 18 01 20 00 1C 00 00 00'));
    await reported(session);
    await user.click(panelBypass());
    await reported(session);
    expect(key()).toHaveTextContent(/7 /);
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

describe('Cab/IR', () => {
  it('tabs Mic, Position, High Pass, Low Pass, Level', async () => {
    const { user } = await open('Cab/IR');
    screen.getByRole('group', { name: 'Placement' });
    screen.getByRole('group', { name: 'Filter' });
    screen.getByRole('combobox', { name: 'Mic' }).focus();
    await user.tab();
    expect(screen.getByRole('combobox', { name: 'Position' })).toHaveFocus();
    for (const name of ['High Pass', 'Low Pass', 'Level']) {
      await user.tab();
      expect(screen.getByRole('slider', { name: new RegExp(`^${name}`) })).toHaveFocus();
    }
  });

  const choice = (name: string) => screen.getByRole('combobox', { name });
  const key = () => screen.getByRole('button', { name: /^Cab Slot/ });
  const modal = () => screen.getByRole('dialog', { name: 'Cab Slot' });
  type User = ReturnType<typeof userEvent.setup>;

  /** Opens the Cab Slot modal, auditions a slot and keeps it. */
  async function pickSlot(user: User, option: RegExp) {
    await user.click(key());
    await user.click(within(modal()).getByRole('button', { name: option }));
    await user.click(within(modal()).getByRole('button', { name: 'Done' }));
  }
  const optional = (name: string) => screen.queryByRole('combobox', { name });
  const bypass = () => screen.getByRole('button', { name: 'Bypass' });

  async function choose(user: ReturnType<typeof userEvent.setup>, name: string, option: RegExp) {
    choice(name).focus();
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('option', { name: option }));
  }

  /** The cab settings have their own read, after the dump. */
  const read = () => vi.waitFor(() => shows('High Pass', '20 Hz'), { timeout: 3000 });

  /** The Demo Device with a user IR in Cab Slot 3. */
  const withUserIr: DemoOptions = {
    data: {
      ...DEMO_DATA,
      cabSlots: DEMO_DATA.cabSlots.with(2, { name: 'My IR', mic: '', position: 1 }),
    },
  };

  it('sends the recorded frame for a Cab Slot', async () => {
    const { user, sent } = await open('Cab/IR');
    await read();
    await pickSlot(user, /^3 /);
    await vi.waitFor(() => expect(sent()).toEqual([RECORDED_WRITES['Cab/IR slot select 3']]));
    expect(key()).toHaveTextContent(/Cab Slot 3 /);
  });

  it('puts back the Cab Slot on Cancel and on Esc, and sends nothing when unchanged', async () => {
    const { user, sent, session } = await open('Cab/IR');
    await read();
    await user.click(key());
    await user.click(within(modal()).getByRole('button', { name: 'Cancel' }));
    expect(sent()).toEqual([]);

    await user.click(key());
    await user.click(within(modal()).getByRole('button', { name: /^4 / }));
    await vi.waitFor(() => expect(sent()).toEqual([toHex(selectCabSlot(4))]));
    expect(within(modal()).getByRole('button', { name: /^4 / })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await reported(session);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await vi.waitFor(() => expect(sent().at(-1)).toBe(toHex(selectCabSlot(2))));
  });

  it('puts back bypass on Cancel', async () => {
    const { user, sent, session } = await open('Cab/IR');
    await read();
    await user.click(bypass());
    await vi.waitFor(() => expect(sent()).toEqual([toHex(selectCabSlot(0))]));
    await reported(session);
    await user.click(key());
    await user.click(within(modal()).getByRole('button', { name: /^4 / }));
    await vi.waitFor(() => expect(sent()).toHaveLength(2));
    await reported(session);
    await user.click(within(modal()).getByRole('button', { name: 'Cancel' }));
    await vi.waitFor(() => expect(sent().at(-1)).toBe(toHex(selectCabSlot(0))));
    expect(sent()).toHaveLength(3);
  });

  it('bypasses, and brings back the Cab Slot that was there', async () => {
    const { user, sent, session } = await open('Cab/IR');
    await read();
    await user.click(bypass());
    expect(bypass()).toHaveAttribute('aria-pressed', 'true');
    expect(key()).toHaveTextContent('Bypassed');
    expect(knob('Level')).toHaveAttribute('aria-disabled', 'true');
    expect(optional('Mic')).not.toBeInTheDocument();
    await vi.waitFor(() => expect(sent()).toEqual([toHex(selectCabSlot(0))]));
    await reported(session);
    await user.click(bypass());
    await vi.waitFor(() => expect(sent().at(-1)).toBe(toHex(selectCabSlot(2))));
  });

  it('sends Level, shown at once', async () => {
    const { user, sent, session } = await open('Cab/IR');
    await read();
    expect(knob('Level')).toHaveAttribute('aria-valuemin', '-96');
    expect(knob('Level')).toHaveAttribute('aria-valuemax', '12');
    await type(user, 'Level', '-4');
    shows('Level', '-4.0 dB');
    await vi.waitFor(() => expect(sent()).toEqual([toHex(setCabLevel(-4))]));
    await reported(session);
    await vi.waitFor(() => shows('Level', '-4.0 dB'));
  });

  it.each([
    ['High Pass', '120', '120 Hz', setCabHighPass(120), '20', '800'],
    ['Low Pass', '6000', '6000 Hz', setCabLowPass(6000), '1000', '20000'],
  ])('sends %s', async (name, entry, text, frame, min, max) => {
    const { user, sent, session } = await open('Cab/IR');
    await read();
    expect(knob(name)).toHaveAttribute('aria-valuemin', min);
    expect(knob(name)).toHaveAttribute('aria-valuemax', max);
    await type(user, name, entry);
    shows(name, text);
    await vi.waitFor(() => expect(sent()).toEqual([toHex(frame)]));
    await reported(session);
    shows(name, text);
  });

  it('offers the five mics and six positions of a factory cab', async () => {
    const { user } = await open('Cab/IR');
    await read();
    expect(choice('Mic')).toHaveTextContent('Dynamic 57');
    expect(choice('Position')).toHaveTextContent('3');
    choice('Mic').focus();
    await user.keyboard('{Enter}');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Condenser 184',
      'Condenser 414',
      'Dynamic 421',
      'Dynamic 57',
      'Ribbon 160',
    ]);
    await user.keyboard('{Escape}');
    choice('Position').focus();
    await user.keyboard('{Enter}');
    expect(screen.getAllByRole('option')).toHaveLength(6);
  });

  it.each([
    ['Mic', 'Ribbon 160', 'Ribbon 160', 3],
    ['Position', '5', 'Dynamic 57', 5],
  ])('writes %s by loading the cab into its Cab Slot', async (name, option, mic, position) => {
    const { user, sent, writes } = await open('Cab/IR');
    await read();
    await choose(user, name, new RegExp(`^${option}$`));
    const load = loadCabSlot(2, {
      source: 'factory',
      index: DEMO_DATA.factoryCabs.indexOf('212 US TWN C12Q 00s'),
      name: '212 US TWN C12Q 00s',
      mic: { name: mic, position },
    });
    // The Cab Slot is selected again, and no type-94 mic write goes out.
    await vi.waitFor(() => expect(sent()).toEqual([toHex(load), toHex(selectCabSlot(2))]));
    expect(writes().map((frame) => parseFrame(frame).type)).not.toContain(T.CabParameter);
    expect(choice(name)).toHaveTextContent(option);
    expect(await screen.findByRole('button', { name: /Unsaved Changes/ })).toBeInTheDocument();
  });

  it('shows Mic and Position for a factory cab only', async () => {
    const { user } = await open('Cab/IR', withUserIr);
    await read();
    expect(choice('Mic')).toBeInTheDocument();
    await pickSlot(user, /My IR/);
    await vi.waitFor(() => expect(knob('Level')).not.toHaveAttribute('aria-disabled'), {
      timeout: 3000,
    });
    expect(optional('Mic')).not.toBeInTheDocument();
    expect(optional('Position')).not.toBeInTheDocument();
    await pickSlot(user, /^1 /);
    await vi.waitFor(() => expect(choice('Mic')).toHaveTextContent('Ribbon 160'), {
      timeout: 3000,
    });
    expect(choice('Position')).toBeInTheDocument();
  });
});
