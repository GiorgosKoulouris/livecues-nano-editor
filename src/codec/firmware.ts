/**
 * Ported from DrD85/nano-cortex-editor (MIT, Dominik Schmidt) and the AJs Creations
 * editors and protocol notes (MIT, AJs Creations).
 */
/** `"2.3.0+05c36621"` → [2, 3, 0]; `null` when it is not a dotted version. */
export function parseFirmware(version: string): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)(?:\.(\d+))?/.exec(version.trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)] : null;
}

/**
 * Whether the pedal uses the 2.3 encodings (gate reduction, tempo frames). Anything
 * before 2.3, and a version that cannot be read, gets the 2.2.1 ones.
 */
export function uses23Encodings(version: string): boolean {
  const parsed = parseFirmware(version);
  if (!parsed) return false;
  const [major, minor] = parsed;
  return major > 2 || (major === 2 && minor >= 3);
}

export type FirmwareSupport = 'supported' | 'untested';

/** 2.2.1 and 2.3.x are supported; anything else may misbehave. */
export function firmwareSupport(version: string): FirmwareSupport {
  const [major, minor, patch] = parseFirmware(version) ?? [];
  return major === 2 && (minor === 3 || (minor === 2 && patch === 1)) ? 'supported' : 'untested';
}
