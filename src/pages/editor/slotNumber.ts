import { t } from '../../strings';

/** A Preset slot as the list shows it: 01–64. */
export const slotNumber = (index: number) => String(index + 1).padStart(2, '0');
/** The Program Change that loads a slot, numbered from 0 as the pedal does: 0–63. */
export const programLabel = (index: number) => t('row.program', { number: String(index) });
/** A Preset's name as it is shown, also when it has none. */
export const presetLabel = (name: string | undefined) => name || t('presets.unnamed');
