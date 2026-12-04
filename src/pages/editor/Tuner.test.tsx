import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { tunerOff, tunerOn } from '../../codec';
import { toHex } from '../../codec/testing.fixtures';
import { open } from './testing.fixtures';

const key = () => screen.getByRole('button', { name: 'Tuner' });
const panel = () => screen.queryByRole('region', { name: 'Tuner' });
const needle = () => screen.getByRole('meter', { name: 'Cents' });
const gain = () => screen.queryByRole('slider', { name: 'Gain' });

describe('Tuner', () => {
  it('takes over the knob panel, and its needle follows the drifting note', async () => {
    const { user, sent } = await open('Amp');
    await user.click(key());
    expect(key()).toHaveAttribute('aria-pressed', 'true');
    expect(gain()).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Signal Chain' })).toBeInTheDocument();
    expect(sent()).toEqual([toHex(tunerOn({ reference: 440, muted: false, live: true }))]);

    await waitFor(() => expect(screen.getByTestId('tuner-note')).toHaveTextContent('E'));
    const first = needle().getAttribute('aria-valuenow');
    await waitFor(() => expect(needle().getAttribute('aria-valuenow')).not.toBe(first));
    expect(needle().getAttribute('aria-valuetext')).toMatch(/^[+−]?\d+\.\d cents$/);
  });

  it.each(['the key', 'Esc'])('closes with %s', async (how) => {
    const { user, sent } = await open('Amp');
    await user.click(key());
    if (how === 'Esc') await user.keyboard('{Escape}');
    else await user.click(key());
    expect(panel()).not.toBeInTheDocument();
    expect(gain()).toBeInTheDocument();
    await waitFor(() => expect(sent().at(-1)).toBe(toHex(tunerOff())));
  });

  it('stays open when Esc only closes the knob’s entry field', async () => {
    const { user } = await open('Amp');
    await user.click(key());
    await user.dblClick(screen.getByRole('slider', { name: 'Reference A4' }));
    await user.keyboard('{Escape}');
    expect(panel()).toBeInTheDocument();
  });

  it('sets the reference A4 within 400 to 480 Hz and mutes the output', async () => {
    const { user, sent } = await open('Amp');
    await user.click(key());
    const reference = screen.getByRole('slider', { name: 'Reference A4' });
    expect(reference).toHaveAttribute('aria-valuemin', '400');
    expect(reference).toHaveAttribute('aria-valuemax', '480');
    expect(reference).toHaveAttribute('aria-valuetext', '440 Hz');
    await user.type(reference, '{ArrowUp}', { skipClick: true });
    reference.focus();
    await user.keyboard('{End}');
    await waitFor(() => expect(reference).toHaveAttribute('aria-valuetext', '480 Hz'));
    const mute = screen.getByRole('switch', { name: 'Output mute' });
    await user.click(mute);
    expect(mute).toBeChecked();
    await waitFor(() =>
      expect(sent().at(-1)).toBe(toHex(tunerOn({ reference: 480, muted: true, live: true }))),
    );
  });

  it('opens and closes with the Tuner switched on the pedal', async () => {
    const { pedal } = await open('Amp');
    act(() => pedal.setTuner(true));
    await waitFor(() => expect(panel()).toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId('tuner-note')).toHaveTextContent('E'));
    act(() => pedal.setTuner(false));
    await waitFor(() => expect(panel()).not.toBeInTheDocument());
  });
});
