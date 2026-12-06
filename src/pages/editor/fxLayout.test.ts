import { describe, expect, it } from 'vitest';
import { arrangeParams, balancedRows } from './fxLayout';

describe('balancedRows', () => {
  it('shows 5 as 3 + 2, not 4 + 1', () => {
    expect(balancedRows([1, 2, 3, 4, 5], 5).map((r) => r.length)).toEqual([5]);
    expect(balancedRows([1, 2, 3, 4, 5], 4).map((r) => r.length)).toEqual([3, 2]);
  });
  it('rebalances as the width shrinks', () => {
    expect(balancedRows([1, 2, 3, 4, 5], 3).map((r) => r.length)).toEqual([3, 2]);
    expect(balancedRows([1, 2, 3, 4, 5], 2).map((r) => r.length)).toEqual([2, 2, 1]);
  });
  it('shows 6 as 3 + 3 and 7 as 4 + 3 at most 5 wide', () => {
    expect(balancedRows([1, 2, 3, 4, 5, 6], 5).map((r) => r.length)).toEqual([3, 3]);
    expect(balancedRows([1, 2, 3, 4, 5, 6, 7], 5).map((r) => r.length)).toEqual([4, 3]);
  });
  it('gives no rows for nothing', () => {
    expect(balancedRows([], 5)).toEqual([]);
  });
});

describe('arrangeParams', () => {
  it('puts switches and choices in rows above the knobs', () => {
    const knob = (i: number) => i % 2 === 0;
    expect(arrangeParams([0, 1, 2, 3, 4], knob, 5)).toEqual([
      [1, 3],
      [0, 2, 4],
    ]);
  });
  it('shows 5 knobs as 3 + 2 at full width', () => {
    expect(arrangeParams([0, 1, 2, 3, 4], () => true, 5)).toEqual([
      [0, 1, 2],
      [3, 4],
    ]);
  });
});
