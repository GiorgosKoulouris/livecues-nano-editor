import { useState } from 'react';
import { SLOTS_PER_BANK } from '../../codec';
import type { LivePreset } from '../../session';

/**
 * The Capture Slot that ending the Capture's bypass goes back to. A bypassed Capture
 * names none, so the editor remembers it.
 */
export function useLastCaptureSlot(preset: LivePreset | null): number {
  const [last, setLast] = useState<{ index: number; slot: number } | null>(null);
  const slot = preset?.capture.slot;
  if (preset && typeof slot === 'number' && (last?.index !== preset.index || last.slot !== slot)) {
    setLast({ index: preset.index, slot });
  }
  // Without one, as for a Preset stored bypassed: the first of its bank.
  return last && last.index === preset?.index
    ? last.slot
    : ((preset?.capture.bank ?? 1) - 1) * SLOTS_PER_BANK + 1;
}
