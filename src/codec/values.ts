/**
 * Between what the editor shows and what goes over the wire.
 *
 * Curves ported from DrD85/nano-cortex-editor (MIT, Dominik Schmidt) and the AJs
 * Creations editors and protocol notes §16 (MIT, AJs Creations).
 */
import { uses23Encodings } from './firmware.ts';

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export const CAPTURE_DB = { min: -24, max: 12 } as const;

/** Capture Volume: raw 0–128 is −24…0 dB, 128–255 is 0…+12 dB. */
export function captureDbToRaw(db: number): number {
  const value = clamp(db, CAPTURE_DB.min, CAPTURE_DB.max);
  return Math.round(value <= 0 ? ((value + 24) / 24) * 128 : 128 + (value / 12) * 127);
}

export function captureRawToDb(raw: number): number {
  const value = clamp(raw, 0, 255);
  return value <= 128 ? (value / 128) * 24 - 24 : ((value - 128) / 127) * 12;
}

/** Amp knobs are sent raw. */
export const ampRaw = (value: number) => Math.round(clamp(value, 0, 255));

/** Gate reduction 0–100 %: `percent + 108` before 2.3, a share of 255 from 2.3. */
export function gatePercentToRaw(percent: number, firmware: string): number {
  const value = clamp(Math.round(percent), 0, 100);
  return uses23Encodings(firmware) ? Math.round((value * 255) / 100) : value + 108;
}

/** `null` for a raw value that is no percentage on this firmware. */
export function gateRawToPercent(raw: number, firmware: string): number | null {
  const percent = uses23Encodings(firmware) ? Math.round((raw * 100) / 255) : raw - 108;
  return percent >= 0 && percent <= 100 ? percent : null;
}

/** State field 53 is the raw value / 255; a left-out field is 0. */
export const gateStateToPercent = (field: number | undefined, firmware: string) =>
  gateRawToPercent(Math.round((field ?? 0) * 255), firmware);

// Cab/IR level, high pass and low pass travel (0–1), PROTOCOL-NOTES §16.
const CAB_ZERO_DB = 0.66212219;
const CAB_LEVEL_POWER = 0.2841331;
const CAB_FILTER_POWER = 1.68;

export const CAB_RANGES = {
  level: { min: -96, max: 12 },
  highPass: { min: 20, max: 800 },
  lowPass: { min: 1000, max: 20000 },
} as const;

export function cabLevelToTravel(db: number): number {
  const value = clamp(db, CAB_RANGES.level.min, CAB_RANGES.level.max);
  return value <= 0
    ? CAB_ZERO_DB * ((value + 96) / 96) ** (1 / CAB_LEVEL_POWER)
    : CAB_ZERO_DB + (value / 12) * (1 - CAB_ZERO_DB);
}

export function cabTravelToLevel(travel: number): number {
  const n = clamp(travel, 0, 1);
  return n <= CAB_ZERO_DB
    ? (n / CAB_ZERO_DB) ** CAB_LEVEL_POWER * 96 - 96
    : ((n - CAB_ZERO_DB) / (1 - CAB_ZERO_DB)) * 12;
}

export function cabFilterToTravel(filter: 'highPass' | 'lowPass', hz: number): number {
  const { min, max } = CAB_RANGES[filter];
  return clamp((hz - min) / (max - min), 0, 1) ** (1 / CAB_FILTER_POWER);
}

export function cabTravelToFilter(filter: 'highPass' | 'lowPass', travel: number): number {
  const { min, max } = CAB_RANGES[filter];
  return Math.round(min + clamp(travel, 0, 1) ** CAB_FILTER_POWER * (max - min));
}

/** Tempo range in BPM: 30–300 before 2.3; from 2.3 the pedal clamps to 40–240. */
export const tempoRange = (firmware: string) =>
  uses23Encodings(firmware) ? { min: 40, max: 240 } : { min: 30, max: 300 };

export const METRONOME_VOLUME = { min: -60, max: 9 } as const;
/** The Metronome's choices, by the index sent on the wire. */
export const TIME_SIGNATURES = [
  ...['2/4', '3/4', '4/4', '5/4', '6/4', '7/4', '8/4', '9/4', '10/4', '11/4', '12/4', '13/4'],
  ...['3/8', '6/8', '9/8', '12/8', '5/8 (3+2)', '5/8 (2+3)'],
  ...['7/8 (3+2+2)', '7/8 (2+3+2)', '7/8 (2+2+3)'],
] as const;
export const METRONOME_NOTES = ['1/4', '1/8', '1/8T', '1/16'] as const;
export const METRONOME_SOUNDS = ['Blip', 'Digital'] as const;
