/** The log and the problem report of spec §9. Nothing here sends anything. */
import { t } from '../../strings';
import { download } from './download';

export const NEW_ISSUE_URL = 'https://github.com/GiorgosKoulouris/livecues-nano-editor/issues/new';
export const LOG_FILE = 'nanoeditor-log.txt';

type About = { version: string; firmware: string | null; browser: string };

/** Printable ASCII, cut short: what keeps the URL under 2 KB. */
const printable = (value: string, length: number) =>
  value.replace(/[^\x20-\x7e]/g, '').slice(0, length);

/** A new issue, prefilled. It takes no log, so the URL cannot hold any of it. */
export function issueUrl({ version, firmware, browser }: About): string {
  const body = t('report.issueBody', {
    version,
    firmware: firmware === null ? t('report.unknownFirmware') : printable(firmware, 32),
    browser: printable(browser, 200),
  });
  const query = new URLSearchParams({ title: t('report.issueTitle', { version }), body });
  return `${NEW_ISSUE_URL}?${query}`;
}

export type LogOutcome = 'copied' | 'downloaded';

/** Copies the log, or downloads it where the clipboard cannot be written. */
export async function copyLog(text: string): Promise<LogOutcome> {
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    download(LOG_FILE, text, 'text/plain');
    return 'downloaded';
  }
}
