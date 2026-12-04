import type { ReactNode } from 'react';
import type { Category } from './categories';
import { classNames } from './classNames';
import styles from './CategoryGlyph.module.css';

const DRAWINGS: Record<Category, ReactNode> = {
  overdrive: <path d="M6 0 12 12H0Z" />,
  utility: <path d="M1 1h10v10H1Z" />,
  wah: <path d="M0 0h12L6 12Z" />,
  compressor: <path d="M0 0h12L8 6l4 6H0l4-6Z" />,
  pitch: <path d="M6 0l6 6-6 6-6-6Z" />,
  eq: <path d="M0 5h3v7H0zM4.5 0h3v12h-3zM9 3h3v9H9z" />,
  modulation: <path d="M0 8 3 2l3 6 3-6 3 6v3L9 5l-3 6-3-6-3 6Z" />,
  delayReverb: <path d="M0 0h4v12H0zM6 2h3v8H6zM11 4h1v4h-1z" />,
};

type CategoryGlyphProps = {
  category: Category;
  /** Names the glyph where no Category legend stands beside it. */
  label?: string;
};

export function CategoryGlyph({ category, label }: CategoryGlyphProps) {
  return (
    <svg
      className={classNames(styles.glyph, styles[category])}
      viewBox="0 0 12 12"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {DRAWINGS[category]}
    </svg>
  );
}
