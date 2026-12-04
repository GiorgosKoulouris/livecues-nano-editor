/**
 * The editor's copy of the Metronome settings, kept in local storage because the
 * pedal never reports them (PROTOCOL-NOTES §11, AJs Creations, MIT).
 */
import {
  METRONOME_NOTES,
  METRONOME_SOUNDS,
  METRONOME_VOLUME,
  TIME_SIGNATURES,
  type Metronome,
} from '../codec/index.ts';

export const METRONOME_KEY = 'nanoeditor.metronome';

/** Off, 0 dB, 4/4, quarter notes, Blip: Cortex Cloud's defaults. */
export const DEFAULT_METRONOME: Metronome = {
  muted: true,
  volume: 0,
  timeSignature: 2,
  note: 0,
  sound: 0,
};

const isIndex = (value: unknown, list: readonly unknown[]): value is number =>
  Number.isInteger(value) && list[value as number] !== undefined;

/** What is stored, setting by setting; the default for what is missing or not allowed. */
export function loadMetronome(): Metronome {
  let stored: Partial<Record<keyof Metronome, unknown>> = {};
  try {
    stored = JSON.parse(localStorage.getItem(METRONOME_KEY) ?? '{}') ?? {};
  } catch {
    // No storage, or not JSON: the defaults.
  }
  const { muted, volume, timeSignature, note, sound } = stored;
  const { min, max } = METRONOME_VOLUME;
  const base = DEFAULT_METRONOME;
  return {
    muted: typeof muted === 'boolean' ? muted : base.muted,
    volume: typeof volume === 'number' && volume >= min && volume <= max ? volume : base.volume,
    timeSignature: isIndex(timeSignature, TIME_SIGNATURES) ? timeSignature : base.timeSignature,
    note: isIndex(note, METRONOME_NOTES) ? note : base.note,
    sound: isIndex(sound, METRONOME_SOUNDS) ? sound : base.sound,
  };
}

export function storeMetronome(metronome: Metronome): void {
  try {
    localStorage.setItem(METRONOME_KEY, JSON.stringify(metronome));
  } catch {
    // Storage is full or blocked: the settings last as long as the page.
  }
}
