/** Filling a Capture Slot or Cab Slot from the Library (spec §6). */
import { useState } from 'react';
import type { LibraryChoice } from '../../codec';
import { t } from '../../strings';
import { Dialog } from '../../ui/Dialog';
import { Dropdown } from '../../ui/Dropdown';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';

type Source = LibraryChoice['source'];

/** Slots as choices, numbered from `before` + 1. */
export const slotOptions = (names: readonly string[], before = 0) =>
  names.map((name, i) => {
    const number = String(before + i + 1);
    return { value: number, label: `${number} ${name}` };
  });

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

type LibraryList = { label: string; names: readonly string[] };

/**
 * The Library's part of a slot choice: its groups, alphabetical, an empty one left
 * out. `pick` takes the chosen value, which for an item is kept in `loading`.
 */
export function useLibraryPick(
  lists: Record<Source, LibraryList>,
  chooseSlot: (slot: number) => void,
) {
  const [loading, setLoading] = useState<LibraryChoice | null>(null);
  const groups = (['factory', 'user'] as const).flatMap((source) => {
    const { label, names } = lists[source];
    const options = names
      // The position in the Library's own list is what addresses an item.
      .map((name, index) => ({ value: `${source}:${index}`, label: name }))
      .filter((option) => option.label)
      .sort((a, b) => byName.compare(a.label, b.label));
    return options.length ? [{ label, options }] : [];
  });
  const pick = (value: string) => {
    const [source, position] = value.split(':');
    if (source !== 'factory' && source !== 'user') return chooseSlot(Number(value));
    const index = Number(position);
    const name = lists[source].names[index];
    if (name) setLoading({ source, index, name });
  };
  return { groups, pick, loading, done: () => setLoading(null) };
}

type LibraryLoadDialogProps = {
  /** What loading does. */
  warning: string;
  /** Why nothing can be loaded now, if so. */
  refusal: string | null;
  /** The names in the slots. */
  slots: readonly string[];
  initialSlot: number;
  disabled: boolean;
  onLoad: (slot: number) => void;
  onClose: () => void;
};

export function LibraryLoadDialog({
  warning,
  refusal,
  slots,
  initialSlot,
  disabled,
  onLoad,
  onClose,
}: LibraryLoadDialogProps) {
  const [slot, setSlot] = useState(initialSlot);

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('library.title')}
      description={refusal ?? warning}
    >
      {refusal ? (
        <Key onClick={onClose}>{t('library.close')}</Key>
      ) : (
        <>
          <div className={styles.slotChoice}>
            <span className="legend" aria-hidden="true">
              {t('library.slot')}
            </span>
            <Dropdown
              label={t('library.slot')}
              options={slotOptions(slots)}
              value={String(slot)}
              onValueChange={(value) => setSlot(Number(value))}
            />
          </div>
          <Key onClick={onClose}>{t('library.cancel')}</Key>
          <Key
            variant="danger"
            disabled={disabled || slots.length === 0}
            onClick={() => {
              onLoad(slot);
              onClose();
            }}
          >
            {t('library.load')}
          </Key>
        </>
      )}
    </Dialog>
  );
}
