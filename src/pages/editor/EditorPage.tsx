import { t } from '../../strings';
import styles from '../Page.module.css';

export function EditorPage() {
  return (
    <main className={styles.page}>
      <title>{t('editor.title')}</title>
      <h1>{t('editor.heading')}</h1>
    </main>
  );
}
