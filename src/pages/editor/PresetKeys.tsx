/** The keys under the Preset list, acting on the Loaded Preset. */
import { useEffect, useRef, useState } from 'react';
import { checkSnapshot, type Session } from '../../session';
import { t } from '../../strings';
import { Dialog } from '../../ui/Dialog';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';
import { useExperimental } from './experimental';
import { RenameDialog } from './RenameDialog';
import { useEditorState } from './useEditorState';
import { usePresetFiles } from './usePresetFiles';
import { snapshotWarning, useSnapshotCheck } from './useSnapshotCheck';

type PresetKeysProps = {
  session: Session;
  /** The Unsaved Changes guard. */
  guard: (action: () => void) => void;
};

export function PresetKeys({ session, guard }: PresetKeysProps) {
  const { loadedPreset, loadingPreset, presetNames } = useEditorState(session);
  const [renaming, setRenaming] = useState<number | null>(null);
  /** A Save that waits for the reads, or asks; `load` is the session's when asked. */
  const [confirming, setConfirming] = useState<{ index: number; load: number } | null>(null);
  const index = loadedPreset?.index ?? null;
  const disabled = index === null || loadingPreset !== null || !presetNames;
  const files = usePresetFiles(session, guard);
  const importing = useExperimental('presetFileImport');
  const picker = useRef<HTMLInputElement>(null);

  // The dialog was about one Preset: it lapses if the pedal changes it.
  if (renaming !== null && renaming !== index) setRenaming(null);
  if (confirming && (confirming.index !== index || confirming.load !== session.loads)) {
    setConfirming(null);
  }
  const check = useSnapshotCheck(session, confirming?.index ?? null);
  const warning = check && snapshotWarning(check, 'save.noSnapshot');
  const complete = check !== null && warning === null;

  // With a complete Snapshot to fall back on, a Save asks nothing.
  const save = () => {
    if (index === null) return;
    const now = checkSnapshot(session, index);
    if (snapshotWarning(now, 'save.noSnapshot') === null) void session.save();
    else setConfirming({ index, load: session.loads });
  };

  // The reads waited for have all arrived.
  useEffect(() => {
    if (!complete) return;
    const timer = setTimeout(() => {
      setConfirming(null);
      void session.save();
    });
    return () => clearTimeout(timer);
  }, [complete, session]);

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
            className={importing.exp ? styles.wideKey : undefined}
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
        open={warning !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={t(
          check?.kind === 'reading'
            ? 'save.waitingTitle'
            : check?.kind === 'ready'
              ? 'save.incompleteTitle'
              : 'save.title',
        )}
        description={warning ?? undefined}
      >
        <Key onClick={() => setConfirming(null)}>{t('save.cancel')}</Key>
        {check?.kind !== 'reading' && (
          <Key
            variant="danger"
            onClick={() => {
              setConfirming(null);
              void session.save();
            }}
          >
            {t('save.confirm')}
          </Key>
        )}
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
