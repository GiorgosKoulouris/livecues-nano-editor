import * as Menu from '@radix-ui/react-dropdown-menu';
import { useState, type DragEvent } from 'react';
import type { EditorState } from '../../session';
import { t } from '../../strings';
import { classNames } from '../../ui/classNames';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';
import { useExperimental } from './experimental';
import { programLabel, slotNumber } from './slotNumber';
import type { RowAction } from './usePresetListActions';
import { useProgramNumbers } from './useProgramNumbers';

type PresetListProps = Pick<
  EditorState,
  'presetNames' | 'loadedPreset' | 'loadingPreset' | 'unsavedChanges'
> & {
  onLoad: (index: number) => void;
  onRowAction: (action: RowAction, index: number) => void;
  onMove: (from: number, to: number) => void;
};

const ROW_ACTIONS = ['copy', 'swap', 'delete'] as const;

export function PresetList(props: PresetListProps) {
  const { presetNames, loadedPreset, loadingPreset, unsavedChanges } = props;
  const { onLoad, onRowAction, onMove } = props;
  const gates = {
    copy: useExperimental('copy'),
    swap: useExperimental('swap'),
    delete: useExperimental('delete'),
  };
  const move = useExperimental('move');
  const programNumbers = useProgramNumbers();
  const offered = ROW_ACTIONS.filter((action) => gates[action].available);
  // Nothing acts on the list before it is known which Preset is loaded.
  const busy = !loadedPreset || loadingPreset !== null;
  const draggable = move.available && !busy;
  /** The rows a drag started from and is over. */
  const [drag, setDrag] = useState<{ from: number; over: number | null } | null>(null);

  const dragProps = (index: number) =>
    draggable && {
      draggable: true,
      onDragStart: (event: DragEvent) => {
        // Firefox starts no drag without data.
        event.dataTransfer?.setData('text/plain', String(index));
        setDrag({ from: index, over: null });
      },
      onDragOver: (event: DragEvent) => {
        // Something dragged in from elsewhere is not taken.
        if (!drag) return;
        event.preventDefault();
        if (drag.over !== index) setDrag({ ...drag, over: index });
      },
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        setDrag(null);
        if (drag && drag.from !== index) onMove(drag.from, index);
      },
      onDragEnd: () => setDrag(null),
    };

  return (
    <nav className={styles.presets} aria-label={t('presets.title')}>
      {!presetNames && <p className={styles.reading}>{t('presets.reading')}</p>}
      {presetNames && (
        <div className={styles.listBar}>
          {move.available && (
            <p className={`legend ${styles.dragHint}`}>
              {t('row.drag')}
              {move.exp && <span> {t('key.experimental')}</span>}
            </p>
          )}
          <Key
            className={styles.programKey}
            aria-label={t('presets.programKeyName')}
            aria-pressed={programNumbers.on}
            onClick={programNumbers.toggle}
          >
            {t('presets.programKey')}
          </Key>
        </div>
      )}
      <ol>
        {presetNames?.map((name, index) => {
          const loaded = loadedPreset?.index === index;
          return (
            <li
              key={index}
              className={classNames(
                styles.presetRow,
                drag?.over === index && drag.from !== index && styles.dropTarget,
              )}
              {...dragProps(index)}
            >
              <button
                type="button"
                className={styles.preset}
                title={name || undefined}
                aria-current={loaded || undefined}
                // Loading the Loaded Preset again would only discard its changes.
                onClick={() => index !== (loadingPreset ?? loadedPreset?.index) && onLoad(index)}
              >
                <span className={styles.number}>{slotNumber(index)}</span>{' '}
                <span className={classNames(styles.name, !name && styles.unnamed)}>
                  {name || t('presets.unnamed')}
                </span>
                {loaded && unsavedChanges && (
                  <>
                    {' '}
                    <span aria-hidden="true">*</span>
                    <span className="visually-hidden">{t('presets.unsaved')}</span>
                  </>
                )}
                {programNumbers.on && (
                  <>
                    {' '}
                    <span className={classNames(styles.number, styles.program)}>
                      {programLabel(index)}
                    </span>
                  </>
                )}
              </button>
              {offered.length > 0 && (
                <Menu.Root>
                  <Menu.Trigger asChild>
                    <Key
                      variant="quiet"
                      className={styles.rowMenu}
                      disabled={busy}
                      aria-label={t('row.menu', { slot: slotNumber(index) })}
                    >
                      <span aria-hidden="true">⋯</span>
                    </Key>
                  </Menu.Trigger>
                  <Menu.Portal>
                    <Menu.Content className={styles.menu} align="end" sideOffset={4}>
                      {offered.map((action) => (
                        <Menu.Item
                          key={action}
                          className={styles.menuItem}
                          // A Copy onto itself is a Save.
                          disabled={action === 'copy' && loaded}
                          onSelect={() => onRowAction(action, index)}
                        >
                          {t(`row.${action}`)}
                          {gates[action].exp && (
                            <>
                              {' '}
                              <span className="legend">{t('key.experimental')}</span>
                            </>
                          )}
                        </Menu.Item>
                      ))}
                    </Menu.Content>
                  </Menu.Portal>
                </Menu.Root>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
