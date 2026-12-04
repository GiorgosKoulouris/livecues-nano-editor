import { useEffect, useState, type ReactNode } from 'react';
import { checkSnapshot, type Session } from '../../session';
import { t } from '../../strings';
import { Dialog } from '../../ui/Dialog';
import { Key } from '../../ui/Key';
import { useEditorState } from './useEditorState';
import { snapshotWarning, useSnapshotCheck } from './useSnapshotCheck';

type Pending = {
  index: number;
  action: () => void;
  /** Save was pressed while the reads for the Snapshot were still under way. */
  asked?: boolean;
  saving?: boolean;
};

/**
 * The Unsaved Changes guard (spec §4). Wrap every editor action that would discard
 * Unsaved Changes in `guard`, and render `dialog`.
 */
export function useUnsavedChangesGuard(session: Session): {
  guard: (action: () => void) => void;
  dialog: ReactNode;
} {
  const { loadedPreset } = useEditorState(session);
  const [pending, setPending] = useState<Pending | null>(null);

  // The question was about one Preset: it lapses if the pedal changes it or goes away.
  if (pending && pending.index !== loadedPreset?.index) setPending(null);

  const guard = (action: () => void) => {
    // Not `loadedPreset`: the store may be ahead of the last render.
    const { loadedPreset: preset, unsavedChanges } = session.store.getState();
    if (preset && unsavedChanges) setPending({ index: preset.index, action });
    else action();
  };

  const answer = (action?: () => void) => {
    setPending(null);
    action?.();
  };

  // The dialog stays up meanwhile, so that no edit is made that going on would discard.
  const saveAndGoOn = async ({ index, action }: Pending) => {
    setPending({ index, action, saving: true });
    const saved = await session.save();
    setPending(null);
    // A failed Save keeps the changes; the pedal may also have moved on by itself.
    if (saved && session.store.getState().loadedPreset?.index === index) action();
  };
  const saving = pending?.saving ?? false;
  const check = useSnapshotCheck(session, pending?.index ?? null);
  const warning = check && snapshotWarning(check, 'save.noSnapshot');
  const waiting = !!pending?.asked && check?.kind === 'reading';
  // The reads waited for have all arrived. Otherwise the user is to answer again.
  const goOn = !!pending?.asked && !saving && check !== null && warning === null;

  useEffect(() => {
    if (!goOn) return;
    const timer = setTimeout(() => void saveAndGoOn(pending));
    return () => clearTimeout(timer);
  });

  const save = () => {
    if (!pending) return;
    if (checkSnapshot(session, pending.index).kind === 'reading') {
      setPending({ ...pending, asked: true });
    } else void saveAndGoOn(pending);
  };

  const dialog = (
    <Dialog
      open={pending !== null}
      onOpenChange={(open) => !open && !saving && answer()}
      title={t('guard.title')}
      description={warning ? `${t('guard.description')} ${warning}` : t('guard.description')}
    >
      <Key disabled={saving} onClick={() => answer()}>
        {t('guard.cancel')}
      </Key>
      <Key variant="danger" disabled={saving} onClick={() => answer(pending?.action)}>
        {t('guard.discard')}
      </Key>
      <Key disabled={saving || waiting} onClick={save}>
        {t('guard.save')}
      </Key>
    </Dialog>
  );

  return { guard, dialog };
}
