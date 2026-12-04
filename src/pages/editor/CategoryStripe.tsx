import type { Category } from '../../ui/categories';
import { classNames } from '../../ui/classNames';
import styles from './Editor.module.css';

/** The 3px Category tint down the left of an FX Block's key and panel header. */
export function CategoryStripe({ category }: { category: Category }) {
  return (
    <span
      className={classNames(styles.stripe, styles[category])}
      data-category={category}
      aria-hidden="true"
    />
  );
}
