import { t } from '../../strings';
import styles from '../Page.module.css';

export function HelpPage() {
  return (
    <main className={styles.page}>
      <title>{t('help.title')}</title>
      <h1>{t('help.heading')}</h1>
    </main>
  );
}
