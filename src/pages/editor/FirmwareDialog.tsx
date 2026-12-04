import { useState } from 'react';
import type { EditorState } from '../../session';
import { t } from '../../strings';
import { Dialog } from '../../ui/Dialog';
import { Key } from '../../ui/Key';

const STORAGE_KEY = 'nanoeditor.untestedFirmwareSeen';

/** Storage may be blocked or hold something else; then the dialog just shows again. */
function seenVersions(): string[] {
  try {
    const seen: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(seen) ? seen : [];
  } catch {
    return [];
  }
}

function remember(versions: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(versions));
  } catch {
    // Kept for this visit only.
  }
}

/** Warns about an untested firmware, once per version. */
export function FirmwareDialog({ firmware, support }: Pick<EditorState, 'firmware' | 'support'>) {
  const [seen, setSeen] = useState(seenVersions);
  const open = support === 'untested' && firmware !== null && !seen.includes(firmware);

  const dismiss = () => {
    if (!firmware) return;
    const versions = [...seen, firmware];
    remember(versions);
    setSeen(versions);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && dismiss()}
      title={t('firmware.title')}
      description={t('firmware.description', { version: firmware ?? '' })}
    >
      <Key onClick={dismiss}>{t('firmware.continue')}</Key>
    </Dialog>
  );
}
