/** The keys under the Preset list, acting on the Loaded Preset. */
import { useRef, useState } from 'react';
import { canSnapshot, type Session } from '../../session';
import { t } from '../../strings';
import { Dialog } from '../../ui/Dialog';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';
import { useExperimental } from './experimental';
import { RenameDialog } from './RenameDialog';
import { useEditorState } from './useEditorState';
import { usePresetFiles } from './usePresetFiles';

type PresetKeysProps = {
  session: Session;
  /** The Unsaved Changes guard. */
  guard: (action: () => void) => void;
};

export function PresetKeys({ session, guard }: PresetKeysProps) {
  const { loadedPreset, loadingPreset, presetNames } = useEditorState(session);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const index = loadedPreset?.index ?? null;
  const disabled = index === null || loadingPreset !== null || !presetNames;
  const files = usePresetFiles(session, guard);
  const importing = useExperimental('presetFileImport');
  const picker = useRef<HTMLInputElement>(null);

  // The dialog was about one Preset: it lapses if the pedal changes it.
  if (renaming !== null && renaming !== index) setRenaming(null);
  if (confirming !== null && confirming !== index) setConfirming(null);

  // With a Snapshot to fall back on, a Save asks nothing.
  const save = () => {
    if (index !== null && !canSnapshot(session, index)) setConfirming(index);
    else void session.save();
  };

  return (
    <div className={styles.presetKeys}>
      <Key disabled={disabled} onClick={save}>
        {t('preset.save')}
      </Key>
      <Key disabled={disabled} onClick={() => setRenaming(index)}>
        {t('preset.rename')}
      </Key>
      <Key disabled={disabled} onClick={files.exportPreset}>
        {t('preset.export')}
      </Key>
      {importing.available && (
        <>
          <Key
            className={styles.wideKey}
            exp={importing.exp}
            disabled={disabled}
            onClick={() => picker.current?.click()}
          >
            {t('preset.import')}
          </Key>
          <input
            ref={picker}
            type="file"
            accept=".json,application/json"
            data-testid="preset-file"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              // So that choosing the same file again is a change.
              event.target.value = '';
              if (file) void files.importFile(file);
            }}
          />
        </>
      )}
      {files.dialog}
      <Dialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t('save.title')}
        description={t('save.noSnapshot')}
      >
        <Key onClick={() => setConfirming(null)}>{t('save.cancel')}</Key>
        <Key
          variant="danger"
          onClick={() => {
            setConfirming(null);
            void session.save();
          }}
        >
          {t('save.confirm')}
        </Key>
      </Dialog>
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
