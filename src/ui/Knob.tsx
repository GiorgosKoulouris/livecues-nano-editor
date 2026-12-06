// The machined knob (ADR 0001, superseded for the knob by ADR 0005): the only control for continuous parameters.
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import styles from './Knob.module.css';
import {
  bigStep,
  formatValue,
  entryText,
  parseEntry,
  positionToValue,
  snap,
  valueToPosition,
  type Formatter,
  type KnobScale,
} from './knobValue';

export type CommitBy = 'drag' | 'step' | 'typed';

type KnobProps = KnobScale & {
  /** The legend above the knob, and its accessible name. */
  label: string;
  /** In raw units, as are min, max and step. */
  value: number;
  format?: Formatter;
  /** Draws the value arc from zero in display units, wherever that sits on the travel. */
  bipolar?: boolean;
  /** Large is for the main Parameter of a fixed stage. Defaults to small. */
  size?: 'large' | 'small';
  disabled?: boolean;
  /**
   * What Ctrl+click or Cmd+click sets the knob to, asked at the click; `null` while
   * there is nothing to go back to.
   */
  resetValue?: () => number | null;
  /** Every new value, continuously while dragging. */
  onChange: (value: number) => void;
  /** The end of a change: a released drag, or one key, wheel step or typed value. */
  onCommit?: (value: number, by: CommitBy) => void;
};

/** Pixels of vertical drag for the whole travel, and how much Shift stretches them. */
const DRAG_TRAVEL = 200;
const FINE_FACTOR = 10;
/** Wheel pixels for one step. A mouse notch is more, and counts once. */
const WHEEL_STEP = 50;

const SIZE = 64;
const RIDGES = Array.from({ length: 36 }, (_, i) => i * 10);
const CENTRE = SIZE / 2;
const SWEEP = 270;

/** Ctrl or Cmd turns a click into a reset. */
const asksReset = (event: MouseEvent) => event.ctrlKey || event.metaKey;

/** The point at a radius and an angle, in degrees clockwise from the top. */
function point(radius: number, angle: number): string {
  const radians = (angle * Math.PI) / 180;
  const round = (n: number) => Math.round(n * 100) / 100;
  return `${round(CENTRE + radius * Math.sin(radians))} ${round(CENTRE - radius * Math.cos(radians))}`;
}

function arc(radius: number, from: number, to: number): string {
  const large = to - from > 180 ? 1 : 0;
  return `M ${point(radius, from)} A ${radius} ${radius} 0 ${large} 1 ${point(radius, to)}`;
}

const angleAt = (position: number) => (position - 0.5) * SWEEP;

const OUTER = 30;
const INNER = 22;
const MIDDLE = (OUTER + INNER) / 2;
const TRACK = [
  arc(OUTER, angleAt(0), angleAt(1)),
  `L ${point(INNER, angleAt(1))}`,
  `A ${INNER} ${INNER} 0 1 0 ${point(INNER, angleAt(0))}`,
  'Z',
].join(' ');

export function Knob({
  label,
  value,
  min,
  max,
  step,
  skew,
  mapping,
  format,
  bipolar,
  size = 'small',
  disabled,
  resetValue,
  onChange,
  onCommit,
}: KnobProps) {
  const scale: KnobScale = { min, max, step, skew, mapping };
  const labelId = useId();
  // Ids for the cap's gradients and shadow, which are per knob and may not hold a colon.
  const art = useId().replace(/:/g, '');
  const dial = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; position: number; value: number; changed: boolean }>(null);
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState(false);
  const text = formatValue(value, scale, format);
  // Disabling closes the field for good.
  if (disabled && editing) setEditing(false);

  /** A change that is over as soon as it is made. */
  const set = (next: number, by: CommitBy = 'step') => {
    if (next === value) return;
    onChange(next);
    onCommit?.(next, by);
  };

  const wheelRest = useRef(0);
  const onWheel = useRef<(event: WheelEvent) => void>(null);
  useEffect(() => {
    onWheel.current = (event) => {
      // Ctrl and the wheel zooms the page.
      if (disabled || event.ctrlKey) return;
      // Chrome turns Shift and the wheel sideways. Other sideways movement is the page's.
      const delta = event.deltaY || (event.shiftKey ? event.deltaX : 0);
      if (!delta) return;
      event.preventDefault();
      // A drag or the open field has the value.
      if (drag.current || editing) return;
      const notch = event.deltaMode !== 0 || Math.abs(delta) >= WHEEL_STEP;
      wheelRest.current = notch ? 0 : wheelRest.current + delta;
      if (!notch && Math.abs(wheelRest.current) < WHEEL_STEP) return;
      wheelRest.current = 0;
      set(snap(value - Math.sign(delta) * step, scale));
    };
  });
  useEffect(() => {
    // React's wheel listeners are passive, so they cannot stop the page scrolling.
    const element = dial.current!;
    const listener = (event: WheelEvent) => onWheel.current?.(event);
    element.addEventListener('wheel', listener, { passive: false });
    return () => element.removeEventListener('wheel', listener);
  }, []);

  const handleKeyDown = (event: KeyboardEvent) => {
    if (disabled || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      setEditing(true);
      return;
    }
    const next = {
      ArrowUp: value + step,
      ArrowRight: value + step,
      ArrowDown: value - step,
      ArrowLeft: value - step,
      PageUp: value + bigStep(scale),
      PageDown: value - bigStep(scale),
      Home: min,
      End: max,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    set(snap(next, scale));
  };

  const handlePointerDown = (event: PointerEvent) => {
    if (disabled || event.button !== 0) return;
    // A reset, and never a drag, whether or not there is a value for it.
    if (asksReset(event)) {
      const stored = resetValue?.() ?? null;
      if (stored !== null) set(stored);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      y: event.clientY,
      position: valueToPosition(value, scale),
      value,
      changed: false,
    };
    setDragging(true);
  };

  const handlePointerMove = (event: PointerEvent) => {
    const current = drag.current;
    if (!current || disabled) return;
    const travel = event.shiftKey ? DRAG_TRAVEL * FINE_FACTOR : DRAG_TRAVEL;
    const moved = (current.y - event.clientY) / travel;
    if (!moved) return;
    current.y = event.clientY;
    // Kept unsnapped, so that slow movements add up.
    current.position = Math.min(1, Math.max(0, current.position + moved));
    const next = positionToValue(current.position, scale);
    if (next === current.value) return;
    current.value = next;
    current.changed = true;
    onChange(next);
  };

  const endDrag = () => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    setDragging(false);
    if (current.changed) onCommit?.(current.value, 'drag');
  };

  const closeField = () => {
    setEditing(false);
    dial.current?.focus();
  };

  const openField = (event: MouseEvent) => {
    // Two resets in a row are no double-click.
    if (!disabled && !asksReset(event)) setEditing(true);
  };

  const position = valueToPosition(value, scale);
  const origin = bipolar ? valueToPosition(mapping ? mapping.fromDisplay(0) : 0, scale) : 0;
  const angle = angleAt(position);

  return (
    <div className={styles.knob} data-size={size} aria-disabled={disabled || undefined}>
      <span id={labelId} className="legend">
        {label}
      </span>
      <div
        ref={dial}
        className={styles.dial}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-labelledby={labelId}
        aria-orientation="vertical"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={text}
        aria-disabled={disabled || undefined}
        data-dragging={(dragging && !disabled) || undefined}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onLostPointerCapture={endDrag}
        onDoubleClick={openField}
        // Ctrl+click on macOS asks for the context menu too.
        onContextMenu={(event) => {
          if (event.ctrlKey) event.preventDefault();
        }}
      >
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          <defs>
            <linearGradient id={`${art}-edge`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className={styles.edgeLit} />
              <stop offset="0.5" className={styles.edgeMid} />
              <stop offset="1" className={styles.edgeDark} />
            </linearGradient>
            <linearGradient id={`${art}-top`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className={styles.topLit} />
              <stop offset="1" className={styles.topDark} />
            </linearGradient>
            <filter id={`${art}-blur`} x="-30%" y="-30%" width="160%" height="170%">
              <feGaussianBlur stdDeviation="2" />
            </filter>
          </defs>
          <path className={styles.track} d={TRACK} />
          {position !== origin && (
            <path
              className={styles.arc}
              data-part="arc"
              d={arc(
                MIDDLE,
                angleAt(Math.min(origin, position)),
                angleAt(Math.max(origin, position)),
              )}
            />
          )}
          {/* The cap: a soft shadow, a lit edge with a knurled ring, a gradient top. */}
          <circle
            className={styles.shadow}
            cx={CENTRE}
            cy={CENTRE + 3}
            r="21"
            filter={`url(#${art}-blur)`}
          />
          <circle cx={CENTRE} cy={CENTRE} r="20" fill={`url(#${art}-edge)`} />
          <path
            className={styles.ridges}
            d={RIDGES.map((a) => `M ${point(17.5, a)} L ${point(20, a)}`).join(' ')}
          />
          <circle className={styles.top} cx={CENTRE} cy={CENTRE} r="17" fill={`url(#${art}-top)`} />
          <path className={styles.pointer} d={`M ${point(4, angle)} L ${point(14, angle)}`} />
        </svg>
      </div>
      {editing ? (
        <EntryField
          label={label}
          initial={entryText(value, scale)}
          onApply={(entry) => {
            // An untouched field must not round the value to the step grid.
            const next = entry === entryText(value, scale) ? null : parseEntry(entry, scale);
            if (next !== null) set(next, 'typed');
            closeField();
          }}
          onCancel={closeField}
          onLeave={() => setEditing(false)}
        />
      ) : (
        <span className={`readout ${styles.value}`} aria-hidden="true" onDoubleClick={openField}>
          {text}
        </span>
      )}
    </div>
  );
}

type EntryFieldProps = {
  label: string;
  initial: string;
  onApply: (entry: string) => void;
  onCancel: () => void;
  /** Focus has gone elsewhere, which also cancels. */
  onLeave: () => void;
};

/** The inline field for an exact value, in display units. */
function EntryField({ label, initial, onApply, onCancel, onLeave }: EntryFieldProps) {
  const field = useRef<HTMLInputElement>(null);
  // Closing the field moves focus, and that blur must not count as leaving.
  const closed = useRef(false);
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);
  return (
    <input
      ref={field}
      className={`readout ${styles.field}`}
      aria-label={label}
      defaultValue={initial}
      autoComplete="off"
      onBlur={() => {
        if (!closed.current) onLeave();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return;
        // Keeps Esc from closing a panel around the knob as well.
        event.preventDefault();
        event.stopPropagation();
        closed.current = true;
        if (event.key === 'Enter') onApply(event.currentTarget.value);
        else onCancel();
      }}
    />
  );
}
