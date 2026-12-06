/** The grid of Models an FX Block can hold, arranged by Role (spec: FX Model picker). */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { fxCategoryIn, fxModelsFor, type FxBlock, type FxCategory } from '../../codec';
import { t } from '../../strings';
import { CategoryGlyph } from '../../ui/CategoryGlyph';
import { classNames } from '../../ui/classNames';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';
import { CATEGORY_OF, ROLES, fxCategoryName, fxRoleName, stageName } from './stages';
import { useEscape } from './useEscape';

type ModelPickerProps = {
  block: FxBlock;
  /** The Model the FX Block holds now. */
  current: number;
  onPick: (model: number) => void;
  /** Back to the controls, with no change. */
  onClose: () => void;
};

export function ModelPicker({ block, current, onPick, onClose }: ModelPickerProps) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState('');
  const [active, setActive] = useState<number | null>(current);
  useEscape(onClose);
  useEffect(() => field.current?.focus(), []);

  const needle = filter.trim().toLowerCase();
  const models = fxModelsFor(block).filter((model) => model.name.toLowerCase().includes(needle));
  const columns = ROLES.flatMap(({ role, categories }) => {
    const groups = categories.flatMap((category: FxCategory) => {
      const inCategory = models.filter((model) => fxCategoryIn(model, block) === category);
      return inCategory.length > 0 ? [{ category, models: inCategory }] : [];
    });
    return groups.length > 0 ? [{ role, groups }] : [];
  });
  // The order the keys move through: the order shown.
  const order = columns.flatMap((column) =>
    column.groups.flatMap((group) => group.models.map((model) => model.id)),
  );
  const highlighted = active !== null && order.includes(active) ? active : (order[0] ?? null);
  const optionId = (model: number) => `${id}-${model}`;

  const move = (step: number) => {
    if (highlighted === null) return;
    const next = order.indexOf(highlighted) + step;
    setActive(order[Math.min(order.length - 1, Math.max(0, next))]!);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowDown: 1,
      ArrowRight: 1,
      ArrowUp: -1,
      ArrowLeft: -1,
    };
    const step = steps[event.key];
    if (step !== undefined) {
      event.preventDefault();
      move(step);
    } else if (event.key === 'Enter' && highlighted !== null) {
      event.preventDefault();
      onPick(highlighted);
    }
  };
  // Keep the highlighted Model in view.
  useEffect(() => {
    if (highlighted !== null)
      document.getElementById(`${id}-${highlighted}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [id, highlighted]);

  return (
    <div className={styles.picker}>
      <div className={styles.pickerBar}>
        <Key onClick={onClose}>{t('fx.back')}</Key>
        <input
          ref={field}
          className={styles.nameField}
          role="combobox"
          aria-label={t('fx.filter')}
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={highlighted === null ? undefined : optionId(highlighted)}
          aria-autocomplete="list"
          autoComplete="off"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
            setActive(null);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div id={`${id}-list`} role="listbox" aria-label={stageName(block)} className={styles.roles}>
        {columns.length === 0 && <p className={styles.note}>{t('fx.noMatch')}</p>}
        {columns.map(({ role, groups }) => (
          <div key={role} className={classNames(styles.role, role === 'Drive' && styles.roleWide)}>
            <h3 className={`legend ${styles.roleName}`} aria-hidden="true">
              {fxRoleName(role)}
            </h3>
            {groups.map(({ category, models: inCategory }) => (
              <div
                key={category}
                role="group"
                aria-label={fxCategoryName(category)}
                className={styles.modelGroup}
              >
                <p className={`legend ${styles.category}`} aria-hidden="true">
                  <CategoryGlyph category={CATEGORY_OF[category]} />
                  {fxCategoryName(category)} · {inCategory.length}
                </p>
                <div className={styles.tiles}>
                  {inCategory.map((model) => (
                    <div
                      key={model.id}
                      id={optionId(model.id)}
                      role="option"
                      aria-selected={model.id === current}
                      className={classNames(
                        styles.tile,
                        model.id === current && styles.tileCurrent,
                        model.id === highlighted && styles.tileActive,
                      )}
                      onClick={() => onPick(model.id)}
                    >
                      <span
                        className={classNames(styles.stripe, styles[CATEGORY_OF[category]])}
                        aria-hidden="true"
                      />
                      {model.name}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
