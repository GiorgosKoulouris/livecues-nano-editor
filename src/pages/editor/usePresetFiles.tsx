/**
 * Preset File export and import, and applying a Snapshot the same way, with the
 * dialogs they ask and tell with (spec §8).
 */
import { useState } from 'react';
import {
  applySettings,
  offBlocksToRead,
  parsePresetFile,
  presetFile,
  presetFileName,
  readSettings,
  type ApplyWarning,
  type MicChange,
  type PresetFile,
  type PresetFileProblem,
  type PresetSettings,
  type Session,
} from '../../session';
import { t } from '../../strings';
import { Dialog } from '../../ui/Dialog';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';
import { stageName } from './stages';

type View =
  | { kind: 'askOff'; index: number; count: number }
  /** No keys, and it cannot be closed, so that no edit is made meanwhile. */
  | { kind: 'busy'; title: string }
  | { kind: 'askMic'; change: MicChange; answer: (yes: boolean) => void }
  | { kind: 'told'; title: string; description: string; notes?: readonly string[] };

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Revoked at once, some browsers save nothing.
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadPresetFile(
  settings: PresetSettings,
  about: Parameters<typeof presetFile>[1],
) {
  const file = presetFile(settings, about);
  download(presetFileName(about.name), JSON.stringify(file, null, 2));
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

  const write = async (index: number, readOffBlocks: boolean) => {
    const { loadedPreset } = session.store.getState();
    const failed = () => tell(t('export.failedTitle'), t('export.failed'));
    // The question was about one Preset.
    if (loadedPreset?.index !== index) return failed();
    const name = session.presetName(index);
    setView({ kind: 'busy', title: t('export.busy') });
    const read = await readSettings(session, { readOffBlocks });
    const { firmware } = session.store.getState();
    if (!read || !firmware) return failed();
    downloadPresetFile(read.settings, { firmware, name, exported: new Date() });
    if (read.unread.length === 0) return setView(null);
    const notes = read.unread.map((block) => t('export.unread', { stage: stageName(block) }));
    tell(t('export.partTitle'), '', notes);
  };

  const exportPreset = () => {
    const preset = session.store.getState().loadedPreset;
    if (!preset) return;
    const count = offBlocksToRead(preset).length;
    if (count > 0) setView({ kind: 'askOff', index: preset.index, count });
    else void write(preset.index, false);
  };

  /** `source` words the dialogs: a Preset File import or a Snapshot restore. */
  const apply = async ({ name, settings }: PresetFile, source: 'import' | 'restore') => {
    const busy: View = { kind: 'busy', title: t(`${source}.busy`) };
    setView(busy);
    const { done, warnings } = await applySettings(session, settings, {
      confirmMic: (change) =>
        new Promise((resolve) => {
          const answer = (yes: boolean) => {
            setView(busy);
            resolve(yes);
          };
          setView({ kind: 'askMic', change, answer });
        }),
    });
    const notes = warnings.map(warningText);
    if (done) tell(t(`${source}.doneTitle`, { name }), t('import.done'), notes);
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
    const { index, count } = view;
    dialog = (
      <Dialog
        open
        onOpenChange={(open) => !open && setView(null)}
        title={
          count === 1 ? t('export.offTitleOne') : t('export.offTitle', { count: String(count) })
        }
        description={t('export.offDescription')}
      >
        <Key onClick={() => setView(null)}>{t('export.cancel')}</Key>
        <Key onClick={() => void write(index, false)}>{t('export.no')}</Key>
        <Key onClick={() => void write(index, true)}>{t('export.yes')}</Key>
      </Dialog>
    );
  } else if (view?.kind === 'busy') {
    dialog = <Dialog open onOpenChange={() => {}} title={view.title} />;
  } else if (view?.kind === 'askMic') {
    const { change, answer } = view;
    dialog = (
      <Dialog
        open
        onOpenChange={(open) => !open && answer(false)}
        title={t('mic.title', micValues(change))}
        description={t('mic.description', micValues(change))}
      >
        <Key onClick={() => answer(false)}>{t('mic.keep')}</Key>
        <Key variant="danger" onClick={() => answer(true)}>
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

  const restore = (snapshot: PresetFile) => guard(() => void apply(snapshot, 'restore'));

  return { exportPreset, importFile, restore, dialog };
}
