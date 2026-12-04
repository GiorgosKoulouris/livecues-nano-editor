import type { ReactNode } from 'react';
import { classNames } from './classNames';
import styles from './StateChip.module.css';

export const CHIP_SHAPES = ['disc', 'ring', 'square', 'triangle'] as const;
export const CHIP_TONES = ['green', 'red', 'amber'] as const;
export type ChipShape = (typeof CHIP_SHAPES)[number];
export type ChipTone = (typeof CHIP_TONES)[number];

const DRAWINGS: Record<ChipShape, ReactNode> = {
  disc: <circle cx="5" cy="5" r="5" />,
  ring: <circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" strokeWidth="2" />,
  square: <rect width="10" height="10" />,
  triangle: <path d="M5 0 10 10H0Z" />,
};

type StateChipProps = {
  shape: ChipShape;
  tone: ChipTone;
  word: string;
  lit?: boolean;
};

export function StateChip({ shape, tone, word, lit }: StateChipProps) {
  return (
    <span className={styles.chip} data-tone={tone} data-lit={lit || undefined}>
      <svg
        className={classNames(styles.shape, styles[tone], lit && styles.lit)}
        viewBox="0 0 10 10"
        data-shape={shape}
        aria-hidden="true"
      >
        {DRAWINGS[shape]}
      </svg>
      {word}
    </span>
  );
}
