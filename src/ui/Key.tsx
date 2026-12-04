import type { ComponentProps } from 'react';
import { t } from '../strings';
import { classNames } from './classNames';
import styles from './Key.module.css';
import type { KeyVariant } from './keyVariants';

type KeyProps = ComponentProps<'button'> & {
  variant?: KeyVariant;
  /** Marks an Experimental Action. */
  exp?: boolean;
};

export function Key({ variant = 'normal', exp, className, children, ...props }: KeyProps) {
  return (
    <button
      type="button"
      {...props}
      data-variant={variant}
      className={classNames(styles.key, styles[variant], className)}
    >
      {children}
      {exp && (
        <>
          {' '}
          <span className={styles.exp}>{t('key.experimental')}</span>
        </>
      )}
    </button>
  );
}
