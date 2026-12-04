import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { tempoScreenClose } from '../../codec';
import { toHex } from '../../codec/testing.fixtures';
import { METRONOME_KEY } from '../../session';
import { open } from './testing.fixtures';

const key = () => screen.getByRole('button', { name: 'Tempo' });
const panel = () => screen.queryByRole('region', { name: 'Tempo' });
const bpm = () => screen.getByRole('slider', { name: 'BPM' });
const metronome = () => screen.queryByRole('switch', { name: 'Metronome' });

describe.each([
  ['2.3.0', 40, 240],
  ['2.2.1', 30, 300],
])('Tempo on the Demo Device, firmware %s', (firmware, min, max) => {
  it('takes over the knob panel, takes a typed BPM and keeps it', async () => {
    const { user, session } = await open('Amp', { firmware });
    await user.click(key());
    expect(key()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('slider', { name: 'Gain' })).not.toBeInTheDocument();
    expect(bpm()).toHaveAttribute('aria-valuemin', String(min));
    expect(bpm()).toHaveAttribute('aria-valuemax', String(max));
    expect(!!metronome()).toBe(firmware === '2.3.0');

    await user.dblClick(bpm());
    await user.keyboard('93{Enter}');
    expect(bpm()).toHaveAttribute('aria-valuetext', '93 BPM');
    await waitFor(() => expect(session.readingStored).toBe(false));
    await waitFor(() => expect(session.store.getState().unsavedChanges).toBe(true));
    // Once the pedal has reported.
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(session.store.getState().tempo).toMatchObject({ bpm: 93, global: false });
    expect(session.store.getState().loadedPreset?.tempo.bpm).toBe(93);
  });

  it('switches to the global Tempo', async () => {
    const { user, session } = await open('Amp', { firmware });
    await user.click(key());
    await user.click(screen.getByRole('button', { name: 'Global' }));
    await waitFor(() => expect(session.store.getState().loadedPreset?.tempo.global).toBe(true), {
      timeout: 2000,
    });
    expect(screen.getByRole('button', { name: 'Global' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Tempo panel', () => {
  it('turns the Metronome on, and remembers it', async () => {
    const { user, sent } = await open('Amp');
    await user.click(key());
    await user.click(metronome()!);
    expect(metronome()).toBeChecked();
    expect(JSON.parse(localStorage.getItem(METRONOME_KEY)!)).toMatchObject({ muted: false });
    // Closing the panel closes the pedal's tempo screen at once.
    await user.click(key());
    await waitFor(() => expect(sent().at(-1)).toBe(toHex(tempoScreenClose())));
  });

  it('takes the Tempo from taps', async () => {
    const { user } = await open('Amp');
    await user.click(key());
    const before = bpm().getAttribute('aria-valuenow');
    await user.click(screen.getByRole('button', { name: 'Tap' }));
    await new Promise((resolve) => setTimeout(resolve, 400));
    await user.click(screen.getByRole('button', { name: 'Tap' }));
    expect(bpm().getAttribute('aria-valuenow')).not.toBe(before);
  });

  it('closes with Esc, and gives way to the Tuner', async () => {
    const { user, pedal } = await open('Amp');
    await user.click(key());
    await user.keyboard('{Escape}');
    expect(panel()).not.toBeInTheDocument();
    await user.click(key());
    pedal.setTuner(true);
    await waitFor(() => expect(panel()).not.toBeInTheDocument());
    expect(key()).toHaveAttribute('aria-pressed', 'false');
    await user.click(key());
    await waitFor(() => expect(panel()).toBeInTheDocument());
  });
});
