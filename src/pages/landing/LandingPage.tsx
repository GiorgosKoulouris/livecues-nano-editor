import { t } from '../../strings';
import styles from '../Page.module.css';

export function LandingPage() {
  return (
    <main className={styles.page}>
      <title>{t('landing.title')}</title>
      <h1>{t('app.name')}</h1>
      <p>{t('app.tagline')}</p>
    </main>
  );
}
