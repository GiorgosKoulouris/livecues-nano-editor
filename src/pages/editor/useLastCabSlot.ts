import { useState } from 'react';
import type { LivePreset } from '../../session';

/**
 * The Cab Slot that ending the Cab/IR's bypass goes back to. A bypassed Cab/IR names
 * none, so the editor remembers it.
 */
export function useLastCabSlot(preset: LivePreset | null): number {
  const [last, setLast] = useState<{ index: number; slot: number } | null>(null);
  const slot = preset?.cabIr.slot;
  if (preset && typeof slot === 'number' && (last?.index !== preset.index || last.slot !== slot)) {
    setLast({ index: preset.index, slot });
  }
  // Without one, as for a Preset stored bypassed: the first.
  return last && last.index === preset?.index ? last.slot : 1;
}
