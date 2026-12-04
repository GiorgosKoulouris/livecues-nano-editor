import { useEffect, useState } from 'react';
import type { EditorState } from '../../session';
import { t } from '../../strings';

export const NOTICE_MS = 6000;

/** The text of the session's latest notice, for a short while. */
export function useBriefNotice(notice: EditorState['notice']): string | null {
  const [expired, setExpired] = useState<number | null>(null);
  const id = notice?.id ?? null;

  useEffect(() => {
    if (id === null) return;
    const timer = setTimeout(() => setExpired(id), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [id]);

  return notice && notice.id !== expired ? t(`chip.${notice.kind}`) : null;
}
