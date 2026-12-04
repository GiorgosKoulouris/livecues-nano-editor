// The numbers behind a Knob: clamping, snapping, travel, formatting and typed entry.

/** Between a parameter's raw values and the units a user reads. The curve lives in these two. */
export type DisplayMapping = {
  toDisplay: (raw: number) => number;
  fromDisplay: (display: number) => number;
};

/**
 * The range of a parameter's raw values, which are in display units where there is no
 * mapping. The knob's travel is linear in raw values, unless skewed.
 */
export type KnobScale = {
  min: number;
  max: number;
  step: number;
  /** travel = ((value − min) / (max − min)) ^ skew; linear without one. */
  skew?: number;
  mapping?: DisplayMapping;
};

/** Turns a value in display units into the text shown, unit included. */
export type Formatter = (display: number) => string;

export function clamp(value: number, { min, max }: KnobScale): number {
  return Math.min(max, Math.max(min, value));
}

function decimals(n: number): number {
  const [mantissa = '', exponent = '0'] = String(n).split('e');
  return Math.max(0, (mantissa.split('.')[1]?.length ?? 0) - Number(exponent));
}

/** The nearest value on the step grid. Both ends of the range count as on it. */
export function snap(value: number, scale: KnobScale): number {
  const { min, max, step } = scale;
  if (value >= max) return max;
  const snapped = min + Math.round((value - min) / step) * step;
  return clamp(Number(snapped.toFixed(Math.max(decimals(step), decimals(min)))), scale);
}

/** Where a value sits on the knob's travel, from 0 to 1. */
export function valueToPosition(value: number, scale: KnobScale): number {
  const { min, max, skew = 1 } = scale;
  // A choice with one option has no range.
  return max === min ? 0 : ((clamp(value, scale) - min) / (max - min)) ** skew;
}

export function positionToValue(position: number, scale: KnobScale): number {
  const { min, max, skew = 1 } = scale;
  return snap(min + position ** (1 / skew) * (max - min), scale);
}

/** The Page Up and Page Down step. */
export function bigStep({ min, max, step }: KnobScale): number {
  const steps = Math.max(1, Math.round((max - min) / 10 / step));
  return Number((steps * step).toFixed(decimals(step)));
}

export function toDisplay(value: number, { mapping }: KnobScale): number {
  return mapping ? mapping.toDisplay(value) : value;
}

export function formatValue(value: number, scale: KnobScale, format?: Formatter): string {
  const display = toDisplay(value, scale);
  if (format) return format(display);
  if (scale.mapping) return String(Number(display.toFixed(2)));
  return display.toFixed(decimals(scale.step));
}

/** What the entry field starts with: the bare value in display units. */
export function entryText(value: number, scale: KnobScale): string {
  return String(Number(toDisplay(value, scale).toFixed(4)));
}

/**
 * The raw value for typed text in display units, or null if it is not one. Anything after the
 * number is taken for the unit, and a leading k there means thousands.
 */
export function parseEntry(text: string, scale: KnobScale): number | null {
  // A comma before three digits separates thousands; any other is a decimal mark.
  const plain = text
    .replace(/(?<=[1-9]\d{0,2}),(?=\d{3}(?!\d))/g, '')
    .replace(',', '.')
    .replace('−', '-');
  const match = /^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(k?)/i.exec(plain);
  if (!match) return null;
  const display = Number(match[1]) * (match[2] ? 1000 : 1);
  const raw = scale.mapping ? scale.mapping.fromDisplay(display) : display;
  return Number.isNaN(raw) ? null : snap(raw, scale);
}
