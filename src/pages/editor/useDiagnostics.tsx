/** Copy log and Report a problem (spec §9). */
import { useEffect, useState } from 'react';
import type { Session } from '../../session';
import { t } from '../../strings';
import { Dialog } from '../../ui/Dialog';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';
import { copyLog, issueUrl, LOG_FILE, type LogOutcome } from './problemReport';
import { NOTICE_MS } from './useBriefNotice';
import { useEditorState } from './useEditorState';

/** The log as it was when the dialog opened: what is reviewed is what is copied. */
type Report = { log: string; outcome: LogOutcome | null };

export function useDiagnostics(session: Session) {
  const { firmware, connection } = useEditorState(session);
  // A report is often about a lost connection, which takes the firmware with it.
  const [lastFirmware, setLastFirmware] = useState(firmware);
  // Forgotten when another connection starts, which may be to another pedal.
  const known = connection === 'connecting' ? null : (firmware ?? lastFirmware);
  if (known !== lastFirmware) setLastFirmware(known);
  const [report, setReport] = useState<Report | null>(null);
  // An object, so that copying again starts its time again.
  const [lastCopy, setLastCopy] = useState<{ outcome: LogOutcome } | null>(null);

  useEffect(() => {
    if (!lastCopy) return;
    const timer = setTimeout(() => setLastCopy(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [lastCopy]);

  const copy = async () => setLastCopy({ outcome: await copyLog(session.log.export()) });

  const open = () => setReport({ log: session.log.export(), outcome: null });

  const url = issueUrl({
    version: __APP_VERSION__,
    firmware: lastFirmware,
    browser: navigator.userAgent,
  });

  const copyAndOpen = async ({ log }: Report) => {
    // Copied first: once the new tab has the focus, the clipboard refuses.
    const outcome = await copyLog(log);
    window.open(url, '_blank', 'noopener,noreferrer');
    setReport((now) => now && { ...now, outcome });
  };

  const dialog = report && (
    <Dialog
      open
      wide
      onOpenChange={(next) => !next && setReport(null)}
      title={t('report.title')}
      description={t('report.description')}
      body={
        <>
          <pre className={styles.log} role="region" aria-label={t('report.log')} tabIndex={0}>
            {report.log}
          </pre>
          <p role="status">
            {report.outcome && (
              <>
                {t(`report.${report.outcome}`, { file: LOG_FILE })}{' '}
                {/* The browser may have blocked the tab, and does not say. */}
                <a href={url} target="_blank" rel="noopener noreferrer">
                  {t('report.link')}
                </a>
              </>
            )}
          </p>
        </>
      }
    >
      <Key onClick={() => setReport(null)}>{t('report.close')}</Key>
      <Key variant="lit" onClick={() => void copyAndOpen(report)}>
        {t('report.confirm')}
      </Key>
    </Dialog>
  );

  const notice = lastCopy && t(`chip.log.${lastCopy.outcome}`);

  return { copy, open, notice, dialog };
}
