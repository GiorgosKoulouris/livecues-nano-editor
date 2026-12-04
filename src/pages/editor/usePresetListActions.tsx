/**
 * Copy, Move, Swap and Delete from the Preset list, with the dialogs they ask and
 * tell with (spec §8).
 */
import { useId, useState, type FormEvent } from 'react';
import { presetNameProblems, type Session } from '../../session';
import { t } from '../../strings';
import { Dialog } from '../../ui/Dialog';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';
import { useExperimental } from './experimental';
import { PresetChoiceDialog } from './PresetChoiceDialog';
import { presetLabel, slotNumber } from './slotNumber';
import { useEditorState } from './useEditorState';
import { snapshotWarning, useSnapshotCheck } from './useSnapshotCheck';

export type RowAction = 'copy' | 'swap' | 'delete';

type View =
  /** `loaded` is the Loaded Preset when it was asked. */
  | { kind: RowAction; index: number; loaded: number }
  /** No keys, and it cannot be closed, so that nothing else is done meanwhile. */
  | { kind: 'busy'; title: string }
  | { kind: 'failed'; title: string };

export function usePresetListActions(session: Session, guard: (action: () => void) => void) {
  const { connection, presetNames, loadedPreset } = useEditorState(session);
  const [view, setView] = useState<View | null>(null);
  const gates = {
    copy: useExperimental('copy'),
    swap: useExperimental('swap'),
    delete: useExperimental('delete'),
  };

  // Only deleting the Loaded Preset takes a Snapshot.
  const deleting = view?.kind === 'delete' && view.index === view.loaded ? view.index : null;
  const check = useSnapshotCheck(session, deleting);

  // A question is about the Presets as they were: it lapses if the pedal changes the
  // Loaded Preset or goes away, or the action is switched off.
  if (view && 'index' in view) {
    if (view.loaded !== loadedPreset?.index || !gates[view.kind].available) setView(null);
  } else if (view && connection !== 'connected') setView(null);

  const run = async (kind: RowAction | 'move', work: () => Promise<boolean>) => {
    setView({ kind: 'busy', title: t(`${kind}.busy`) });
    const done = await work();
    setView(done ? null : { kind: 'failed', title: t(`${kind}.failedTitle`) });
  };

  const onRowAction = (kind: RowAction, index: number) => {
    const loaded = session.store.getState().loadedPreset?.index;
    if (loaded !== undefined) setView({ kind, index, loaded });
  };

  const onMove = (from: number, to: number) =>
    guard(() => void run('move', () => session.move(from, to)));

  const close = () => setView(null);
  const names = presetNames ?? [];
  const about = (index: number) => ({
    number: String(index + 1),
    name: presetLabel(names[index]),
  });

  let dialog = null;
  if (view?.kind === 'copy') {
    const { index } = view;
    dialog = (
      <CopyDialog
        key={index}
        index={index}
        names={names}
        description={t('copy.description', about(index))}
        exp={gates.copy.exp}
        onCopy={(name) => void run('copy', () => session.copy(index, name))}
        onClose={close}
      />
    );
  } else if (view?.kind === 'swap') {
    const { index } = view;
    dialog = (
      <PresetChoiceDialog
        key={index}
        title={t('swap.title', about(index))}
        label={t('swap.with')}
        placeholder={t('swap.choose')}
        cancel={t('rearrange.cancel')}
        confirm={t('swap.confirm')}
        names={names}
        except={index}
        exp={gates.swap.exp}
        onChoose={(other) => {
          close();
          guard(() => void run('swap', () => session.swap(index, other)));
        }}
        onClose={close}
      />
    );
  } else if (view?.kind === 'delete') {
    const { index, loaded } = view;
    const remove = () => void run('delete', () => session.delete(index));
    dialog = (
      <Dialog
        open
        onOpenChange={(open) => !open && close()}
        title={t('delete.title', about(index))}
        description={
          check
            ? (snapshotWarning(check, 'delete.noSnapshot') ?? t('delete.loaded'))
            : t('delete.other')
        }
      >
        <Key onClick={close}>{t('rearrange.cancel')}</Key>
        <Key
          variant="danger"
          exp={gates.delete.exp}
          disabled={check?.kind === 'reading'}
          onClick={() => {
            close();
            // Only deleting the Loaded Preset gives up its Unsaved Changes.
            if (index === loaded) guard(remove);
            else remove();
          }}
        >
          {t('delete.confirm')}
        </Key>
      </Dialog>
    );
  } else if (view?.kind === 'busy') {
    dialog = <Dialog open onOpenChange={() => {}} title={view.title} />;
  } else if (view?.kind === 'failed') {
    dialog = (
      <Dialog
        open
        onOpenChange={(open) => !open && close()}
        title={view.title}
        description={t('rearrange.failed')}
      >
        <Key onClick={close}>{t('rearrange.close')}</Key>
      </Dialog>
    );
  }

  return { onRowAction, onMove, dialog };
}

type CopyDialogProps = {
  index: number;
  names: readonly string[];
  description: string;
  exp: boolean;
  onCopy: (name: string) => void;
  onClose: () => void;
};

/** Confirms the target and asks the Copy's name. */
function CopyDialog({ index, names, description, exp, onCopy, onClose }: CopyDialogProps) {
  const [name, setName] = useState('');
  // Nothing is told off before anything is typed.
  const [touched, setTouched] = useState(false);
  const problemsId = useId();
  const problems = presetNameProblems(name, index, names);
  const shown = touched ? problems : [];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (problems.length === 0) onCopy(name.trim());
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('copy.title', { slot: slotNumber(index) })}
      description={description}
      body={
        <form className={styles.renameForm} onSubmit={submit}>
          <label className={styles.renameForm}>
            <span className="legend">{t('rename.name')}</span>
            <input
              className={styles.nameField}
              value={name}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={shown.length > 0}
              aria-describedby={problemsId}
              onChange={(event) => {
                setName(event.target.value);
                setTouched(true);
              }}
            />
          </label>
          <div id={problemsId} role="alert" className={styles.problems}>
            {shown.map((problem) => (
              <p key={problem}>{t(`rename.${problem}`)}</p>
            ))}
          </div>
          <div className={styles.renameKeys}>
            <Key onClick={onClose}>{t('rearrange.cancel')}</Key>
            <Key type="submit" variant="danger" exp={exp}>
              {t('copy.confirm')}
            </Key>
          </div>
        </form>
      }
    />
  );
}
