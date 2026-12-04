// Tap tempo as the AJs Creations editor counts it (MIT, AJs Creations).

/** A longer pause starts a new count. */
const PAUSE_MS = 2500;
const KEPT = 5;

/**
 * Adds a tap to `taps` (times in ms). The BPM of the average gap between the taps
 * kept, or `null` after the first.
 */
export function tapTempo(taps: number[], now: number): number | null {
  const last = taps.at(-1);
  if (last !== undefined && now - last > PAUSE_MS) taps.length = 0;
  taps.push(now);
  if (taps.length > KEPT) taps.shift();
  if (taps.length < 2) return null;
  const gap = (now - taps[0]!) / (taps.length - 1);
  return Math.round(60000 / gap);
}
