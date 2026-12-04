import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Knob } from './Knob';

type Props = Partial<ComponentProps<typeof Knob>>;

/** A Knob whose owner keeps the value, as the editor does. */
function setup({ value: initial = 50, ...props }: Props = {}) {
  const onChange = vi.fn();
  const onCommit = vi.fn();
  function Owner() {
    const [value, setValue] = useState(initial);
    return (
      <Knob
        label="Gain"
        min={0}
        max={100}
        step={1}
        format={(v) => `${v} %`}
        {...props}
        value={value}
        onChange={(next) => {
          onChange(next);
          setValue(next);
        }}
        onCommit={onCommit}
      />
    );
  }
  const view = render(<Owner />);
  return { ...view, onChange, onCommit, knob: screen.getByRole('slider', { name: 'Gain' }) };
}

describe('Knob', () => {
  it('is a slider named by its label, reading its value in display units', () => {
    const { knob } = setup({
      value: 25,
      mapping: { toDisplay: (raw) => raw / 10, fromDisplay: (shown) => shown * 10 },
      format: (v) => `${v.toFixed(1)} dB`,
    });
    expect(knob).toHaveAttribute('aria-valuemin', '0');
    expect(knob).toHaveAttribute('aria-valuemax', '100');
    expect(knob).toHaveAttribute('aria-valuenow', '25');
    expect(knob).toHaveAttribute('aria-valuetext', '2.5 dB');
    expect(screen.getByText('2.5 dB')).toBeInTheDocument();
  });

  it.each([
    ['{ArrowUp}', 51],
    ['{ArrowRight}', 51],
    ['{ArrowDown}', 49],
    ['{ArrowLeft}', 49],
    ['{PageUp}', 60],
    ['{PageDown}', 40],
    ['{Home}', 0],
    ['{End}', 100],
  ])('is reached by Tab and moved by %s', async (key, expected) => {
    const { knob, onChange, onCommit } = setup();
    await userEvent.tab();
    expect(knob).toHaveFocus();
    await userEvent.keyboard(key);
    expect(knob).toHaveAttribute('aria-valuenow', String(expected));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(expected);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(expected, expect.any(String));
  });

  it('reports nothing for a key that cannot move it, or one with a modifier', async () => {
    const { onChange, onCommit } = setup({ value: 100 });
    await userEvent.tab();
    await userEvent.keyboard('{ArrowUp}{End}{Control>}{Home}{/Control}');
    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('steps with the wheel, and keeps the page from scrolling', () => {
    const { knob, onCommit } = setup();
    expect(fireEvent.wheel(knob, { deltaY: -100 })).toBe(false);
    expect(knob).toHaveAttribute('aria-valuenow', '51');
    fireEvent.wheel(knob, { deltaY: 100 });
    fireEvent.wheel(knob, { deltaY: 100 });
    expect(knob).toHaveAttribute('aria-valuenow', '49');
    expect(onCommit).toHaveBeenLastCalledWith(49, expect.any(String));
    // Chrome turns Shift and the wheel into a sideways scroll.
    fireEvent.wheel(knob, { deltaX: -100, shiftKey: true });
    expect(knob).toHaveAttribute('aria-valuenow', '50');
    // A sideways swipe is left to the page.
    expect(fireEvent.wheel(knob, { deltaX: -100 })).toBe(true);
    expect(knob).toHaveAttribute('aria-valuenow', '50');
  });

  it('adds up the small movements of a touchpad into steps', () => {
    const { knob } = setup();
    for (let i = 0; i < 4; i++) fireEvent.wheel(knob, { deltaY: -10 });
    expect(knob).toHaveAttribute('aria-valuenow', '50');
    fireEvent.wheel(knob, { deltaY: -10 });
    expect(knob).toHaveAttribute('aria-valuenow', '51');
  });

  it('follows a vertical drag, committing once at the end', () => {
    const { knob, onChange, onCommit } = setup();
    fireEvent.pointerDown(knob, { button: 0, pointerId: 1, clientY: 300 });
    expect(knob).toHaveAttribute('data-dragging');
    fireEvent.pointerMove(knob, { pointerId: 1, clientY: 280 });
    expect(onChange).toHaveBeenLastCalledWith(60);
    fireEvent.pointerMove(knob, { pointerId: 1, clientY: 260 });
    expect(onChange).toHaveBeenLastCalledWith(70);
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.pointerUp(knob, { pointerId: 1 });
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(70, expect.any(String));
    expect(knob).not.toHaveAttribute('data-dragging');
  });

  it('commits a drag that ends where it began', () => {
    const { knob, onCommit } = setup();
    fireEvent.pointerDown(knob, { button: 0, pointerId: 1, clientY: 300 });
    fireEvent.pointerMove(knob, { pointerId: 1, clientY: 260 });
    fireEvent.pointerMove(knob, { pointerId: 1, clientY: 300 });
    fireEvent.pointerUp(knob, { pointerId: 1 });
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(50, expect.any(String));
  });

  it('moves ten times more finely while Shift is held', () => {
    const { knob } = setup();
    fireEvent.pointerDown(knob, { button: 0, pointerId: 1, clientY: 300 });
    fireEvent.pointerMove(knob, { pointerId: 1, clientY: 280, shiftKey: true });
    expect(knob).toHaveAttribute('aria-valuenow', '51');
    fireEvent.pointerMove(knob, { pointerId: 1, clientY: 260 });
    expect(knob).toHaveAttribute('aria-valuenow', '61');
  });

  it('commits nothing for a press without a drag, or from another button', () => {
    const { knob, onChange, onCommit } = setup();
    fireEvent.pointerDown(knob, { button: 0, pointerId: 1, clientY: 300 });
    fireEvent.pointerUp(knob, { pointerId: 1 });
    fireEvent.pointerDown(knob, { button: 2, pointerId: 1, clientY: 300 });
    fireEvent.pointerMove(knob, { pointerId: 1, clientY: 200 });
    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('opens a field on double-click, and applies the typed value with Enter', async () => {
    const { knob, onChange, onCommit } = setup();
    await userEvent.dblClick(knob);
    const field = screen.getByRole('textbox', { name: 'Gain' });
    expect(field).toHaveFocus();
    expect(field).toHaveValue('50');
    await userEvent.keyboard('72{Enter}');
    expect(onChange).toHaveBeenCalledExactlyOnceWith(72);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(72, expect.any(String));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(knob).toHaveFocus();
  });

  it('opens the field with Enter too, and cancels with Esc', async () => {
    const outer = vi.fn();
    const { knob, onChange } = setup();
    const listener = (e: KeyboardEvent) => e.key === 'Escape' && outer();
    document.addEventListener('keydown', listener);
    await userEvent.tab();
    await userEvent.keyboard('{Enter}72{Escape}');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(knob).toHaveAttribute('aria-valuenow', '50');
    expect(knob).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
    expect(outer).not.toHaveBeenCalled();
    document.removeEventListener('keydown', listener);
  });

  it.each(['loud{Enter}', '72{Tab}'])('leaves the value alone after %s', async (typed) => {
    const { knob, onChange } = setup();
    await userEvent.dblClick(knob);
    await userEvent.keyboard(typed);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('changes nothing on Enter in an untouched field, even off the step grid', async () => {
    const { knob, onChange } = setup({ value: 50.4 });
    await userEvent.dblClick(knob);
    await userEvent.keyboard('{Enter}');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ignores the wheel while the field is open', async () => {
    const { knob, onChange } = setup();
    await userEvent.dblClick(knob);
    expect(fireEvent.wheel(knob, { deltaY: -100 })).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('drops the field for good when disabled', async () => {
    const props = { label: 'Gain', value: 50, min: 0, max: 100, step: 1, onChange: () => {} };
    const { rerender } = render(<Knob {...props} />);
    await userEvent.dblClick(screen.getByRole('slider'));
    rerender(<Knob {...props} disabled />);
    rerender(<Knob {...props} />);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('cannot be moved or edited while disabled', async () => {
    const { knob, onChange } = setup({ disabled: true });
    expect(knob).toHaveAttribute('aria-disabled', 'true');
    await userEvent.tab();
    expect(knob).not.toHaveFocus();
    fireEvent.keyDown(knob, { key: 'ArrowUp' });
    fireEvent.wheel(knob, { deltaY: -100 });
    fireEvent.pointerDown(knob, { button: 0, pointerId: 1, clientY: 300 });
    fireEvent.pointerMove(knob, { pointerId: 1, clientY: 200 });
    await userEvent.dblClick(knob);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each(['ctrlKey', 'metaKey'])('resets with a %s click, and starts no drag', (modifier) => {
    const { knob, onChange, onCommit } = setup({ resetValue: () => 30 });
    fireEvent.pointerDown(knob, { button: 0, pointerId: 1, clientY: 300, [modifier]: true });
    expect(knob).not.toHaveAttribute('data-dragging');
    fireEvent.pointerMove(knob, { pointerId: 1, clientY: 200 });
    fireEvent.pointerUp(knob, { pointerId: 1 });
    expect(knob).toHaveAttribute('aria-valuenow', '30');
    expect(onChange).toHaveBeenCalledExactlyOnceWith(30);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(30, 'step');
  });

  it.each<[string, Props]>([
    ['it has nothing to reset to', {}],
    ['the value to reset to is unknown', { resetValue: () => null }],
    ['it is disabled', { resetValue: () => 30, disabled: true }],
  ])('does nothing on a Ctrl+click when %s', (_, props) => {
    const { knob, onChange, onCommit } = setup(props);
    fireEvent.pointerDown(knob, { button: 0, pointerId: 1, clientY: 300, ctrlKey: true });
    expect(knob).not.toHaveAttribute('data-dragging');
    fireEvent.pointerMove(knob, { pointerId: 1, clientY: 200 });
    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('keeps the context menu shut on a Ctrl+click only', () => {
    const { knob } = setup();
    // `false`: the default was prevented.
    expect(fireEvent.contextMenu(knob, { ctrlKey: true })).toBe(false);
    expect(fireEvent.contextMenu(knob)).toBe(true);
  });

  it('opens no field on a double Ctrl+click', () => {
    const { knob } = setup();
    fireEvent.doubleClick(knob, { ctrlKey: true });
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('draws its arc from the start of the travel, or from zero when bipolar', () => {
    const arc = (props: Props) => {
      const { container, unmount } = setup(props);
      const d = container.querySelector('[data-part="arc"]')?.getAttribute('d');
      unmount();
      return d;
    };
    // From -135° (lower left) of a circle around 32,32.
    expect(arc({ value: 100 })).toMatch(/^M 13\.62 50\.38 A/);
    expect(arc({ value: 0 })).toBeUndefined();
    // Zero of −24…+12 is two thirds round: +45°, upper right.
    const volume = { min: -24, max: 12, bipolar: true };
    expect(arc({ ...volume, value: 12 })).toMatch(/^M 50\.38 13\.62 A/);
    expect(arc({ ...volume, value: -24 })).toMatch(/ 50\.38 13\.62$/);
    expect(arc({ ...volume, value: 0 })).toBeUndefined();
    // Zero in display units, where there is a mapping: raw 25 here.
    const mapping = { toDisplay: (raw: number) => raw - 25, fromDisplay: (v: number) => v + 25 };
    expect(arc({ value: 25, mapping, bipolar: true })).toBeUndefined();
  });
});
