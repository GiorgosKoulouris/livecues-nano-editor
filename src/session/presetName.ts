/**
 * The pedal's rules for Preset names (spec §3).
 *
 * Ported from DrD85/nano-cortex-editor (MIT, Dominik Schmidt).
 */
const MIN_CHARACTERS = 4;
const MAX_BYTES = 64;

export type PresetNameProblem = 'tooShort' | 'taken' | 'tooLong';

/**
 * The rules `name` breaks for the Preset in slot `index`, among `names` of all
 * slots. Spaces around it do not count: send it trimmed.
 */
export function presetNameProblems(
  name: string,
  index: number,
  names: readonly string[],
): PresetNameProblem[] {
  const wanted = name.trim();
  const lower = wanted.toLowerCase();
  const problems: PresetNameProblem[] = [];
  if ([...wanted].length < MIN_CHARACTERS) problems.push('tooShort');
  // Unnamed slots do not take the empty name.
  if (lower && names.some((other, i) => i !== index && other.trim().toLowerCase() === lower)) {
    problems.push('taken');
  }
  if (new TextEncoder().encode(wanted).length > MAX_BYTES) problems.push('tooLong');
  return problems;
}
