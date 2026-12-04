/** What a Snapshot would be now, and the words for what it would lack. */
import { useEffect, useReducer } from 'react';
import { checkSnapshot, type Session, type SnapshotCheck, type StoredPart } from '../../session';
import { t } from '../../strings';
import { stageName } from './stages';

export const partNames = (parts: readonly StoredPart[]) => parts.map(stageName).join(', ');

/** Follows `checkSnapshot` of slot `index` while the reads are still under way. */
export function useSnapshotCheck(session: Session, index: number | null): SnapshotCheck | null {
  const [looks, look] = useReducer((n: number) => n + 1, 0);
  const check = index === null ? null : checkSnapshot(session, index);
  const reading = check?.kind === 'reading';
  // The reads can end without a change to the store. `looks`: another Preset's may
  // have begun by the time the wait is over, so it is taken up again.
  useEffect(() => {
    if (!reading) return;
    let left = false;
    void session.storedSettled().then(() => {
      if (!left) look();
    });
    return () => {
      left = true;
    };
  }, [reading, looks, session]);
  return check;
}

/** What to say before an overwrite; `null` if a complete Snapshot will be taken. */
export function snapshotWarning(
  check: SnapshotCheck,
  none: 'save.noSnapshot' | 'delete.noSnapshot',
): string | null {
  if (check.kind === 'reading') return t('snapshot.reading');
  if (check.kind === 'none') return t(none);
  if (check.missing.length === 0) return null;
  return t('snapshot.incomplete', { parts: partNames(check.missing) });
}
