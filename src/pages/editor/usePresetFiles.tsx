/**
 * Preset File export and import, and applying a Snapshot the same way, with the
 * dialogs they ask and tell with (spec §8).
 */
import { useState } from 'react';
import {
  applyFile,
  exportPreset,
  parsePresetFile,
  presetFile,
  presetFileName,
  type Answer,
  type Ask,
  type Question,
  type ApplyWarning,
  type MicChange,
  type PresetFile,
  type PresetFileProblem,
  type PresetSettings,
  type Session,
  type StoredPart,
} from '../../session';
import { t } from '../../strings';
import { Dialog } from '../../ui/Dialog';
import { Key } from '../../ui/Key';
import { download } from './download';
import styles from './Editor.module.css';
import { stageName } from './stages';
import { partNames } from './useSnapshotCheck';

/** What a restore applies: a Snapshot says what it lacks. */
type Applied = PresetFile & { missing?: StoredPart[] };

type View =
  | { kind: 'askOff'; count: number; answer: (answer: Answer) => void }
  /** No keys, and it cannot be closed, so that no edit is made meanwhile. */
  | { kind: 'busy'; title: string }
  | { kind: 'askMic'; change: MicChange; answer: (answer: 'yes' | 'no') => void }
  | { kind: 'told'; title: string; description: string; notes?: readonly string[] };

export function downloadPresetFile(
  settings: PresetSettings,
  about: Parameters<typeof presetFile>[1],
) {
  const file = presetFile(settings, about);
  download(presetFileName(about.name), JSON.stringify(file, null, 2), 'application/json');
}

const problemText = (problem: PresetFileProblem) =>
  t(`import.${problem.kind}`, {
    ...('path' in problem && { path: problem.path }),
    ...('version' in problem && { version: problem.version }),
  });

const micValues = ({ slot, cab, mic, position }: MicChange) => ({
  slot: String(slot),
  cab,
  mic,
  position: String(position),
});

function warningText(warning: ApplyWarning): string {
  switch (warning.kind) {
    case 'captureName':
    case 'cabName': {
      const { expected, actual, slot } = warning;
      return t(`import.${warning.kind}`, { expected, actual, slot: String(slot) });
    }
    case 'captureLibrary':
    case 'cabLibrary':
      return t(`import.${warning.kind}`, { name: warning.name ?? t('unit.none') });
    case 'fxMissing':
    case 'fxUnknown':
      return t(`import.${warning.kind}`, { stage: stageName(warning.block) });
    case 'micLoaded':
    case 'micKept':
    case 'micFailed':
      return t(`import.${warning.kind}`, micValues(warning));
    case 'micUnset':
      return t('import.micUnset', { mic: warning.mic, position: String(warning.position) });
  }
}

export function usePresetFiles(session: Session, guard: (action: () => void) => void) {
  const [view, setView] = useState<View | null>(null);

  const tell = (title: string, description: string, notes?: readonly string[]) =>
    setView({ kind: 'told', title, description, notes });

  /** Asks through a dialog, and goes back to `busy` once it is answered. */
  const asking = (busy: View): Ask => {
    const ask = (question: Question) =>
      new Promise<Answer>((resolve) => {
        const answer = (given: Answer) => {
          setView(busy);
          resolve(given);
        };
        setView(
          question.kind === 'readOffBlocks'
            ? { kind: 'askOff', count: question.count, answer }
            : { kind: 'askMic', change: question.change, answer },
        );
      });
    return ask as Ask;
  };

  const exportFile = async () => {
    const busy: View = { kind: 'busy', title: t('export.busy') };
    setView(busy);
    const outcome = await exportPreset(session, asking(busy));
    if (outcome.kind === 'cancelled') return setView(null);
    if (outcome.kind === 'failed') return tell(t('export.failedTitle'), t('export.failed'));
    const { settings, name, firmware, unread } = outcome;
    downloadPresetFile(settings, { firmware, name, exported: new Date() });
    if (unread.length === 0) return setView(null);
    const notes = unread.map((block) => t('export.unread', { stage: stageName(block) }));
    tell(t('export.partTitle'), '', notes);
  };

  /** `source` words the dialogs: a Preset File import or a Snapshot restore. */
  const apply = async ({ name, settings, missing }: Applied, source: 'import' | 'restore') => {
    const busy: View = { kind: 'busy', title: t(`${source}.busy`) };
    setView(busy);
    const outcome = await applyFile(session, { settings, missing }, asking(busy));
    const notes = outcome.warnings.map(warningText);
    if (outcome.missing) notes.unshift(t('restore.lacks', { parts: partNames(outcome.missing) }));
    if (outcome.done) tell(t(`${source}.doneTitle`, { name }), t('import.done'), notes);
    else tell(t(`${source}.failedTitle`), t(`${source}.stopped`), notes);
  };

  const importFile = async (file: File) => {
    let text: string;
    try {
      text = await file.text();
    } catch {
      return tell(t('import.failedTitle'), t('import.unreadable'));
    }
    const result = parsePresetFile(text);
    if (!result.ok) return tell(t('import.failedTitle'), problemText(result.problem));
    guard(() => void apply(result.file, 'import'));
  };

  let dialog = null;
  if (view?.kind === 'askOff') {
    const { count, answer } = view;
    dialog = (
      <Dialog
        open
        onOpenChange={(open) => !open && answer('cancel')}
        title={
          count === 1 ? t('export.offTitleOne') : t('export.offTitle', { count: String(count) })
        }
        description={t('export.offDescription')}
      >
        <Key onClick={() => answer('cancel')}>{t('export.cancel')}</Key>
        <Key onClick={() => answer('no')}>{t('export.no')}</Key>
        <Key onClick={() => answer('yes')}>{t('export.yes')}</Key>
      </Dialog>
    );
  } else if (view?.kind === 'busy') {
    dialog = <Dialog open onOpenChange={() => {}} title={view.title} />;
  } else if (view?.kind === 'askMic') {
    const { change, answer } = view;
    dialog = (
      <Dialog
        open
        onOpenChange={(open) => !open && answer('no')}
        title={t('mic.title', micValues(change))}
        description={t('mic.description', micValues(change))}
      >
        <Key onClick={() => answer('no')}>{t('mic.keep')}</Key>
        <Key variant="danger" onClick={() => answer('yes')}>
          {t('mic.load')}
        </Key>
      </Dialog>
    );
  } else if (view?.kind === 'told') {
    dialog = (
      <Dialog
        open
        onOpenChange={(open) => !open && setView(null)}
        title={view.title}
        description={view.description || undefined}
        body={
          view.notes?.length ? (
            <ul className={styles.fileNotes}>
              {view.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          ) : null
        }
      >
        <Key onClick={() => setView(null)}>{t('import.close')}</Key>
      </Dialog>
    );
  }

  const restore = (snapshot: Applied) => guard(() => void apply(snapshot, 'restore'));

  return { exportPreset: exportFile, importFile, restore, dialog };
}
