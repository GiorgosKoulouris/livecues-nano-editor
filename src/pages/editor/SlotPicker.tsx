/**
 * Choosing a Capture Slot or Cab Slot in a wide Dialog (spec: Capture Slot and Cab/IR
 * pickers). A slot is sent at once, so that it can be heard; Done keeps it, and Cancel
 * or Esc puts back what was active when the Dialog opened.
 */
import { useRef, useState } from 'react';
import type { SlotChoice } from '../../codec';
import { t } from '../../strings';
import { classNames } from '../../ui/classNames';
import { Dialog } from '../../ui/Dialog';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';

/** A run of slots, numbered from `before` + 1. */
export type SlotBank = { label: string | null; names: readonly string[]; before: number };

/** The Library's groups, as `useLibraryPick` makes them. */
export type LibraryGroup = { label: string; options: readonly { value: string; label: string }[] };

type SlotPickerProps = {
  /** The name of the choice, as on the key. */
  label: string;
  /** What is active now, as the key shows it. */
  current: string;
  banks: readonly SlotBank[];
  /** The slot in use; `null` while bypassed, `'library'` for one straight from the Library. */
  slot: SlotChoice;
  libraryGroups: readonly LibraryGroup[];
  disabled: boolean;
  onSlot: (slot: number) => void;
  onBypass: () => void;
  /** Takes a Library option's value; the Dialog closes. */
  onLibrary: (value: string) => void;
};

export function SlotPicker({ label, current, ...props }: SlotPickerProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Key aria-haspopup="dialog" disabled={props.disabled} onClick={() => setOpen(true)}>
        {label} {current}
      </Key>
      {open && <SlotPickerDialog title={label} {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

type DialogProps = Omit<SlotPickerProps, 'label' | 'current'> & {
  title: string;
  onClose: () => void;
};

function SlotPickerDialog({
  title,
  banks,
  slot,
  libraryGroups,
  disabled,
  onSlot,
  onBypass,
  onLibrary,
  onClose,
}: DialogProps) {
  const [filter, setFilter] = useState('');
  // What to put back on Cancel: the state when the Dialog opened.
  const opened = useRef(slot);
  const bypassed = slot === null;

  const cancel = () => {
    const before = opened.current;
    // Nothing is sent to a pedal that has gone, or for a Capture that came from the Library.
    if (disabled) return onClose();
    if (before === null) {
      if (!bypassed) onBypass();
    } else if (typeof before === 'number' && slot !== before) {
      onSlot(before);
    }
    onClose();
  };

  const needle = filter.trim().toLowerCase();
  const matches = (name: string) => name.toLowerCase().includes(needle);
  const shownBanks = banks
    .map((bank) => ({
      ...bank,
      slots: bank.names
        .map((name, i) => ({ number: bank.before + i + 1, name }))
        .filter(({ name }) => matches(name)),
    }))
    .filter((bank) => bank.slots.length > 0);
  const shownLibrary = libraryGroups
    .map((group) => ({ ...group, options: group.options.filter((o) => matches(o.label)) }))
    .filter((group) => group.options.length > 0);
  const none = shownBanks.length === 0 && shownLibrary.length === 0;

  const body = (
    <div className={styles.slotPicker}>
      <div className={styles.slotBar}>
        <input
          className={styles.nameField}
          aria-label={t('slots.filter')}
          autoComplete="off"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
        <Key aria-pressed={bypassed} disabled={disabled} onClick={() => !bypassed && onBypass()}>
          {t('slots.bypass')}
        </Key>
      </div>
      {none && <p className={styles.note}>{t('slots.noMatch')}</p>}
      <div className={styles.slotColumns}>
        <div className={styles.slotBanks}>
          {shownBanks.map((bank, b) => (
            <div
              key={bank.label ?? b}
              role="group"
              aria-label={bank.label ?? title}
              className={styles.modelGroup}
            >
              {bank.label && (
                <p className={`legend ${styles.category}`} aria-hidden="true">
                  {bank.label}
                </p>
              )}
              <div className={styles.slotTiles}>
                {bank.slots.map(({ number, name }) => (
                  <button
                    key={number}
                    type="button"
                    aria-pressed={number === slot}
                    disabled={disabled}
                    className={classNames(styles.tile, number === slot && styles.tileCurrent)}
                    onClick={() => onSlot(number)}
                  >
                    {number} {name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        {shownLibrary.length > 0 && (
          <div className={styles.slotLibrary}>
            {shownLibrary.map((group) => (
              <div
                key={group.label}
                role="group"
                aria-label={group.label}
                className={styles.modelGroup}
              >
                <p className={`legend ${styles.category}`} aria-hidden="true">
                  {group.label}
                </p>
                {group.options.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    disabled={disabled}
                    className={classNames(styles.tile, styles.libraryItem)}
                    onClick={() => {
                      onClose();
                      onLibrary(option.value);
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <Dialog open wide onOpenChange={(open) => !open && cancel()} title={title} body={body}>
      <Key variant="quiet" onClick={cancel}>
        {t('slots.cancel')}
      </Key>
      <Key variant="lit" onClick={onClose}>
        {t('slots.done')}
      </Key>
    </Dialog>
  );
}
