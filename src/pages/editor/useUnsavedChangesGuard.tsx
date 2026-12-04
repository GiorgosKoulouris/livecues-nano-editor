import { useState, type ReactNode } from 'react';
import { hasUnsavedChanges, type Session } from '../../session';
import { t } from '../../strings';
import { Dialog } from '../../ui/Dialog';
import { Key } from '../../ui/Key';
import { useEditorState } from './useEditorState';

type Pending = { index: number; action: () => void };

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
    const state = session.store.getState();
    const { loadedPreset: preset, loadingPreset } = state;
    // An edit counts at once: the pedal reports its Unsaved Changes only a moment later.
    // While another Preset loads, the old one's changes are already given up.
    if (preset && hasUnsavedChanges(state) && loadingPreset === null) {
      setPending({ index: preset.index, action });
    } else action();
  };

  const answer = (action?: () => void) => {
    setPending(null);
    action?.();
  };

  const dialog = (
    <Dialog
      open={pending !== null}
      onOpenChange={(open) => !open && answer()}
      title={t('guard.title')}
      description={t('guard.description')}
    >
      <Key onClick={() => answer()}>{t('guard.cancel')}</Key>
      <Key variant="danger" onClick={() => answer(pending?.action)}>
        {t('guard.discard')}
      </Key>
    </Dialog>
  );

  return { guard, dialog };
}
