import { t } from '../../strings';
import styles from './Editor.module.css';

export function HelpLink() {
  return (
    // A new tab: leaving the page would drop the Bluetooth connection.
    <a
      className={styles.link}
      href={`${import.meta.env.BASE_URL}help/`}
      target="_blank"
      rel="noreferrer"
    >
      {t('editor.help')}
    </a>
  );
}
