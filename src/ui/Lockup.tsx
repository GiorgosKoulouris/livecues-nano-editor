import { t } from '../strings';
import styles from './Lockup.module.css';

export function Lockup() {
  return (
    <span className={styles.lockup}>
      {t('lockup.family')} <span className={styles.product}>{t('lockup.product')}</span>
    </span>
  );
}
