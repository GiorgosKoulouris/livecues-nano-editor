import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CATEGORIES } from './categories';
import { CategoryGlyph } from './CategoryGlyph';

describe('CategoryGlyph', () => {
  it('draws a different shape for each of the 8 Categories', () => {
    const drawings = CATEGORIES.map((category) => {
      const { container, unmount } = render(<CategoryGlyph category={category} />);
      const drawing = container.querySelector('svg')!.innerHTML;
      unmount();
      return drawing;
    });
    expect(new Set(drawings).size).toBe(8);
  });

  it('is hidden from assistive technology beside a Category legend', () => {
    const { container } = render(<CategoryGlyph category="wah" />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('is a named image when it stands alone', () => {
    render(<CategoryGlyph category="wah" label="Wah/Filter" />);
    expect(screen.getByRole('img', { name: 'Wah/Filter' })).toBeInTheDocument();
  });
});
