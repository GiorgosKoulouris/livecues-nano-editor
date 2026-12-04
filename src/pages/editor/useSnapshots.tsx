/** Takes Snapshots before a Save, and the dialog that lists them (spec §8). */
import { useEffect, useState } from 'react';
import { keepSnapshots, listSnapshots, type Session, type StoredSnapshot } from '../../session';
import { t } from '../../strings';
import { Dialog } from '../../ui/Dialog';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';
import { useExperimental } from './experimental';
import { slotNumber } from './slotNumber';
import { partNames } from './useSnapshotCheck';
import { useEditorState } from './useEditorState';
import { downloadPresetFile, usePresetFiles } from './usePresetFiles';

/** `null` while they are read. */
type View = { snapshots: StoredSnapshot[] | 'failed' | null };

const when = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium' });

export function useSnapshots(session: Session, guard: (action: () => void) => void) {
  const { connection, serial, loadedPreset, loadingPreset } = useEditorState(session);
  const [view, setView] = useState<View | null>(null);
  const files = usePresetFiles(session, guard);
  const restoring = useExperimental('snapshotRestore');

  useEffect(() => keepSnapshots(session), [session]);

  if (view && connection !== 'connected') setView(null);

  const open = () => {
    setView({ snapshots: null });
    const show = (snapshots: View['snapshots']) => setView((now) => now && { snapshots });
    if (!serial) return show([]);
    listSnapshots(serial).then(show, () => show('failed'));
  };

  const exportFile = ({ settings, name, firmware }: StoredSnapshot) =>
    downloadPresetFile(settings, { firmware, name, exported: new Date() });

  const list = view?.snapshots;
  const message =
    list === null
      ? t('snapshots.reading')
      : list === 'failed'
        ? t('snapshots.failed')
        : list?.length === 0
          ? t('snapshots.empty')
          : t(restoring.available ? 'snapshots.description' : 'snapshots.exportOnly');

  const dialog = (
    <>
      <Dialog
        open={view !== null}
        onOpenChange={(next) => !next && setView(null)}
        title={t('snapshots.title')}
        description={message}
        body={
          Array.isArray(list) && list.length > 0 ? (
            <ul className={styles.snapshots}>
              {list.map((snapshot) => (
                <li key={snapshot.id}>
                  <span className={styles.snapshotName}>{snapshot.name}</span>
                  <span className={`legend ${styles.readout}`}>
                    {t('snapshots.slot', { slot: slotNumber(snapshot.index) })}
                  </span>
                  <time
                    className={`legend ${styles.readout}`}
                    dateTime={new Date(snapshot.taken).toISOString()}
                  >
                    {when.format(snapshot.taken)}
                  </time>
                  {snapshot.missing && (
                    <span className={styles.snapshotLacks}>
                      {t('snapshots.lacks', { parts: partNames(snapshot.missing) })}
                    </span>
                  )}
                  <span className={styles.snapshotKeys}>
                    {restoring.available && (
                      <Key
                        exp={restoring.exp}
                        disabled={!loadedPreset || loadingPreset !== null}
                        onClick={() => {
                          setView(null);
                          files.restore(snapshot);
                        }}
                      >
                        {t('snapshots.restore')}
                      </Key>
                    )}
                    <Key onClick={() => exportFile(snapshot)}>{t('snapshots.export')}</Key>
                  </span>
                </li>
              ))}
            </ul>
          ) : null
        }
      >
        <Key onClick={() => setView(null)}>{t('snapshots.close')}</Key>
      </Dialog>
      {files.dialog}
    </>
  );

  return { open, dialog };
}
