/** The keys under the Preset list, acting on the Loaded Preset. */
import { useState } from 'react';
import type { Session } from '../../session';
import { t } from '../../strings';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';
import { RenameDialog } from './RenameDialog';
import { useEditorState } from './useEditorState';

export function PresetKeys({ session }: { session: Session }) {
  const { loadedPreset, loadingPreset, presetNames } = useEditorState(session);
  const [renaming, setRenaming] = useState<number | null>(null);
  const index = loadedPreset?.index ?? null;
  const disabled = index === null || loadingPreset !== null || !presetNames;

  // The dialog was about one Preset: it lapses if the pedal changes it.
  if (renaming !== null && renaming !== index) setRenaming(null);

  return (
    <div className={styles.presetKeys}>
      <Key disabled={disabled} onClick={() => void session.save()}>
        {t('preset.save')}
      </Key>
      <Key disabled={disabled} onClick={() => setRenaming(index)}>
        {t('preset.rename')}
      </Key>
      {renaming !== null && presetNames && (
        <RenameDialog
          index={renaming}
          names={presetNames}
          onRename={(name) => session.rename(renaming, name)}
          onClose={() => setRenaming(null)}
        />
      )}
    </div>
  );
}
