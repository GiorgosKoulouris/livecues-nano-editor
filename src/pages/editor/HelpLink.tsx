import { t } from '../../strings';
import type { HelpAnchor } from '../help/anchors';
import styles from './Editor.module.css';

/** Opens the help page at the section for what is on screen. */
export function HelpLink({ anchor }: { anchor: HelpAnchor }) {
  return (
    // A new tab: leaving the page would drop the Bluetooth connection.
    <a
      className={styles.link}
      href={`${import.meta.env.BASE_URL}help/#${anchor}`}
      target="_blank"
      rel="noreferrer"
    >
      {t('editor.help')}
    </a>
  );
}
