/** Ctrl+click or Cmd+click sets a knob back to its value in the Stored Settings. */
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { setAmpKnob } from '../../codec';
import { parseFrame } from '../../codec/frame';
import { MessageType as T } from '../../codec/messageTypes';
import { toHex } from '../../codec/testing.fixtures';
import { DEMO_DATA, copyPreset } from '../../demo/data';
import { open } from './testing.fixtures';

/** The reads take their time, above all one that has to be made again. */
const LONG = { timeout: 10_000 };

type User = Awaited<ReturnType<typeof open>>['user'];

const knob = (name: string) => screen.getByRole('slider', { name });
const value = (name: string) => knob(name).getAttribute('aria-valuenow');
const ctrlClick = (name: string) =>
  fireEvent.pointerDown(knob(name), { button: 0, pointerId: 1, ctrlKey: true });

/** Waits for a knob whose value has been read. */
async function ready(name: string) {
  await vi.waitFor(() => expect(knob(name)).not.toHaveAttribute('aria-disabled'), {
    timeout: 10_000,
  });
}

/** Turns a knob to an end of its travel, and returns where it was. */
async function turn(user: User, name: string) {
  await ready(name);
  const was = value(name)!;
  knob(name).focus();
  await user.keyboard(was === knob(name).getAttribute('aria-valuemax') ? '{Home}' : '{End}');
  expect(value(name)).not.toBe(was);
  return was;
}

/** Waits until the Stored Settings have all that can be read of them. */
const settled = (session: Awaited<ReturnType<typeof open>>['session']) =>
  vi.waitFor(() => expect(session.readingStored).toBe(false), LONG);

/** Ctrl+clicks a knob, and expects nothing to move or be sent. */
async function staysPut(name: string, sent: () => string[]) {
  const now = value(name);
  const before = sent().length;
  ctrlClick(name);
  expect(value(name)).toBe(now);
  // A write would have gone out by now.
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(sent()).toHaveLength(before);
}

async function chooseCabSlot(user: User, option: number) {
  await user.click(screen.getByRole('button', { name: /^Cab Slot/ }));
  const dialog = within(screen.getByRole('dialog'));
  await user.click(
    within(dialog.getByRole('group', { name: 'Cab Slot' })).getAllByRole('button')[option]!,
  );
  await user.click(dialog.getByRole('button', { name: 'Done' }));
}

/** The Demo Device with Post FX 2 of the first Preset on. */
function delayOn() {
  const first = copyPreset(DEMO_DATA.presets[0]!);
  first.fxBlocks.post2.enabled = true;
  return { data: { ...DEMO_DATA, presets: DEMO_DATA.presets.with(0, first) } };
}

/** The label of the stage's first knob, once its values are read. */
async function firstKnob() {
  const [first] = await screen.findAllByRole('slider', {}, LONG);
  return document.getElementById(first!.getAttribute('aria-labelledby')!)!.textContent;
}

describe('Knob reset', { timeout: 30_000 }, () => {
  it.each([
    ['Gate', 'Reduction'],
    ['Capture', 'Capture Volume'],
    ['Amp', 'Gain'],
    ['Cab/IR', 'Level'],
    ['Cab/IR', 'High Pass'],
    ['Cab/IR', 'Low Pass'],
  ] as const)('sets the stored value on %s %s, as an ordinary change', async (stage, name) => {
    const { user, session, sent } = await open(stage);
    await ready(name);
    await settled(session);
    const stored = await turn(user, name);
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    expect(await screen.findByRole('button', { name: /Unsaved Changes/ })).toBeInTheDocument();
    ctrlClick(name);
    expect(value(name)).toBe(stored);
    await vi.waitFor(() => expect(sent()).toHaveLength(2));
  });

  it('sends the stored value to the pedal', async () => {
    const { user, session, sent } = await open('Amp');
    await ready('Gain');
    await settled(session);
    const stored = Number(await turn(user, 'Gain'));
    ctrlClick('Gain');
    await vi.waitFor(() => expect(sent().at(-1)).toBe(toHex(setAmpKnob('gain', stored))));
  });

  it('sends nothing on an untouched Capture Volume that is off the half decibels', async () => {
    const first = copyPreset(DEMO_DATA.presets[0]!);
    first.capture.volumeDb = 1.3;
    const data = { ...DEMO_DATA, presets: DEMO_DATA.presets.with(0, first) };
    const { session, sent } = await open('Capture', { data });
    await ready('Capture Volume');
    await settled(session);
    await staysPut('Capture Volume', sent);
  });

  it('sets the stored value of an FX Block parameter, with Cmd+click too', async () => {
    const { user, session } = await open('Post FX 2', delayOn());
    await settled(session);
    const label = await firstKnob();
    const stored = await turn(user, label);
    fireEvent.pointerDown(knob(label), { button: 0, pointerId: 1, metaKey: true });
    expect(value(label)).toBe(stored);
  });

  it('does nothing while the Stored Settings are unknown', async () => {
    // Connected with Unsaved Changes: what the slot holds is not known.
    const { user, sent } = await open('Amp', undefined, (pedal) => pedal.turnKnob(0, 7));
    await turn(user, 'Gain');
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    await staysPut('Gain', sent);
  });

  it('does nothing where that part has not been read', async () => {
    const { user, session, sent } = await open('Cab/IR', undefined, (pedal) => {
      const write = pedal.write.bind(pedal);
      let dropped = false;
      pedal.write = (frame) => {
        if (dropped || parseFrame(frame).type !== T.CabSettingsRequest) return write(frame);
        dropped = true;
        return Promise.resolve();
      };
    });
    // An edit before the read answers: what it brings is no longer what is stored.
    await vi.waitFor(() => expect(session.store.getState().loadedPreset).not.toBeNull());
    session.perform({ type: 'setCabLevel', db: -3 });
    await settled(session);
    await turn(user, 'High Pass');
    expect(session.missingStored).toContain('cab');
    await staysPut('High Pass', sent);
  });

  it('does nothing once the FX Block holds another Model', async () => {
    const { user, session, sent } = await open('Post FX 2', delayOn());
    await settled(session);
    const before = session.store.getState().loadedPreset!.fxBlocks.post2.model;
    // The last Model of the list is a delay with knobs, and not the Demo's own.
    await user.click(screen.getByRole('button', { name: /^Model / }));
    await user.click(screen.getAllByRole('option').at(-1)!);
    await vi.waitFor(() => {
      const block = session.store.getState().loadedPreset!.fxBlocks.post2;
      expect(block.model).not.toBe(before);
      expect(block.values).not.toBeNull();
    }, LONG);
    const label = await firstKnob();
    await turn(user, label);
    await staysPut(label, sent);
  });

  it('does nothing once the Cab/IR uses another Cab Slot', async () => {
    const { user, session, sent } = await open('Cab/IR');
    await ready('Level');
    await settled(session);
    const before = session.store.getState().loadedPreset!.cabIr.slot;
    await chooseCabSlot(user, before === 1 ? 1 : 0);
    await vi.waitFor(() => expect(session.store.getState().cabSettings).not.toBeNull(), {
      timeout: 10_000,
    });
    await turn(user, 'Level');
    await staysPut('Level', sent);
  });

  it.each([
    ['Tempo', ['BPM', 'Volume']],
    ['Tuner', ['Reference A4']],
  ])('does nothing on the knobs of the %s panel', async (key, names) => {
    const { user, sent } = await open('Amp');
    await user.click(screen.getByRole('button', { name: new RegExp(`^${key}`) }));
    for (const name of names) {
      await screen.findByRole('slider', { name: new RegExp(name) });
      await turn(user, name);
      // The panel's writes wait for the value to settle.
      await new Promise((resolve) => setTimeout(resolve, 2000));
      await staysPut(name, sent);
    }
  });
});
