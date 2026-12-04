import { t } from '../../strings';

/** A Preset slot as the list shows it: 01–64. */
export const slotNumber = (index: number) => String(index + 1).padStart(2, '0');
/** A Preset's name as it is shown, also when it has none. */
export const presetLabel = (name: string | undefined) => name || t('presets.unnamed');
