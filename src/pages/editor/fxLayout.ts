/** Rule-based arrangement of an FX Model's Parameters into rows (spec: Layout, FX Models). */
import { useEffect, useState } from 'react';

/** The most cells in a row at full width. */
export const MAX_PER_ROW = 5;

/** The most knobs in a row: 5 knobs are 3 + 2, 7 are 4 + 3. */
const MAX_KNOBS_PER_ROW = 4;

/** Splits `items` into balanced rows of at most `capacity`: 5 become 3 + 2, not 4 + 1. */
export function balancedRows<T>(items: readonly T[], capacity: number): T[][] {
  const size = Math.max(1, Math.floor(capacity));
  const count = Math.ceil(items.length / size);
  const rows: T[][] = [];
  let from = 0;
  for (let i = 0; i < count; i++) {
    // The first rows take the extra cell: 7 in 3 rows is 3 + 2 + 2.
    const take = Math.floor(items.length / count) + (i < items.length % count ? 1 : 0);
    rows.push(items.slice(from, from + take));
    from += take;
  }
  return rows;
}

/**
 * Switches and choice lists form their own rows above the knobs; each keeps its order.
 * Returns the rows in reading order.
 */
export function arrangeParams(
  indices: readonly number[],
  isKnob: (index: number) => boolean,
  capacity: number,
): number[][] {
  return [
    ...balancedRows(
      indices.filter((i) => !isKnob(i)),
      capacity,
    ),
    // 5 knobs show as 3 + 2, so a knob row holds 4 at most.
    ...balancedRows(indices.filter(isKnob), Math.min(capacity, MAX_KNOBS_PER_ROW)),
  ];
}

/**
 * How many cells fit in a row of the element, up to `MAX_PER_ROW`. Measured from its first
 * cell and its gap; the full count until it is measured (and where nothing measures).
 */
export function useRowCapacity(el: HTMLElement | null): number {
  const [capacity, setCapacity] = useState(MAX_PER_ROW);
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const cell = el.querySelector<HTMLElement>('[data-cell]');
      if (!cell || cell.offsetWidth === 0) return;
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
      const fit = Math.floor((el.clientWidth + gap) / (cell.offsetWidth + gap));
      setCapacity(Math.min(MAX_PER_ROW, Math.max(1, fit)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return capacity;
}
