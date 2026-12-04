/** An FX Block: on/off, its Model and the Model's parameters (spec §6). */
import {
  fxCategoryIn,
  fxModelById,
  fxModelsFor,
  isParamEnabled,
  isSwitchParam,
  knobScaleFor,
  type FxBlock,
  type FxCategory,
  type FxParam,
} from '../../codec';
import { lacksValues } from '../../session';
import { t } from '../../strings';
import { CategoryGlyph } from '../../ui/CategoryGlyph';
import { Dropdown } from '../../ui/Dropdown';
import { Key } from '../../ui/Key';
import { Knob } from '../../ui/Knob';
import styles from './Editor.module.css';
import type { PanelProps } from './StagePanel';
import { CATEGORY_OF, fxCategoryName, stageName } from './stages';

/** The Categories an FX Block may hold are those of its Models, in this order. */
const CATEGORY_ORDER: readonly FxCategory[] = [
  'Overdrive',
  'Utility',
  'Utility/EQ',
  'Wah/Filter',
  'Compressor',
  'Pitch',
  'Modulation',
  'Delay',
  'Reverb',
];

function modelGroups(block: FxBlock) {
  const models = fxModelsFor(block);
  return CATEGORY_ORDER.flatMap((category) => {
    const options = models
      .filter((model) => fxCategoryIn(model, block) === category)
      .map(({ id, name }) => ({ value: String(id), label: name }));
    if (options.length === 0) return [];
    const icon = <CategoryGlyph category={CATEGORY_OF[category]} />;
    return [{ label: fxCategoryName(category), icon, options }];
  });
}

export function FxPanel({
  block,
  preset,
  disabled,
  storedSettings,
  onEdit,
}: PanelProps & { block: FxBlock }) {
  const { enabled, model: modelId, values } = preset.fxBlocks[block];
  const model = fxModelById(modelId);

  return (
    <div className={styles.controls}>
      <Key
        role="switch"
        aria-checked={enabled}
        aria-label={stageName(block)}
        variant={enabled ? 'lit' : 'sunk'}
        disabled={disabled}
        onClick={() => onEdit({ type: 'setFxEnabled', block, on: !enabled })}
      >
        {t(enabled ? 'chain.on' : 'chain.off')}
      </Key>
      <Dropdown
        label={t('fx.model')}
        options={modelGroups(block)}
        value={model ? String(model.id) : ''}
        placeholder={t('chain.unknownModel')}
        disabled={disabled}
        onValueChange={(id) => onEdit({ type: 'setFxModel', block, model: Number(id) })}
      />
      {!enabled && <p className={styles.note}>{t('fx.off')}</p>}
      {lacksValues(preset, block) && <p className={styles.note}>{t('fx.reading')}</p>}
      {enabled &&
        model &&
        values &&
        model.displayOrder.map((index) => (
          <ParamControl
            key={`${model.id}:${index}`}
            param={model.params[index]!}
            value={values[index]!}
            disabled={disabled || !isParamEnabled(model, index, values)}
            storedValue={() => {
              const held = storedSettings()?.fxBlocks[block];
              return held?.model === model.id ? (held.values?.[index] ?? null) : null;
            }}
            onChange={(value) =>
              onEdit({ type: 'setFxParam', block, model: model.id, param: index, value })
            }
          />
        ))}
    </div>
  );
}

type ParamControlProps = {
  param: FxParam;
  /** In display units; the option index of a choice. */
  value: number;
  disabled: boolean;
  /** For a knob; `null` while there is no stored value for it. */
  storedValue: () => number | null;
  onChange: (value: number) => void;
};

function ParamControl({ param, value, disabled, storedValue, onChange }: ParamControlProps) {
  if (param.kind === 'range') {
    const { name, unit, decimals } = param;
    return (
      <Knob
        {...knobScaleFor(param)}
        label={name}
        value={value}
        bipolar={param.min < 0 && param.max > 0}
        format={(v) => {
          const shown = v.toFixed(decimals);
          return unit ? t('unit.value', { value: shown, unit }) : shown;
        }}
        disabled={disabled}
        resetValue={storedValue}
        onChange={onChange}
      />
    );
  }
  const { name, options } = param;
  const on = value === 1;
  return (
    <span className={styles.param}>
      <span className="legend" aria-hidden="true">
        {name}
      </span>
      {isSwitchParam(param) ? (
        // A Legend face, not a lit one: the FX Block's own key is the view's lit key.
        <Key
          role="switch"
          aria-checked={on}
          aria-label={name}
          variant={on ? 'normal' : 'sunk'}
          className={styles.paramKey}
          disabled={disabled}
          onClick={() => onChange(on ? 0 : 1)}
        >
          {t(on ? 'chain.on' : 'chain.off')}
        </Key>
      ) : (
        <Dropdown
          label={name}
          options={options.map((label, i) => ({ value: String(i), label }))}
          value={String(value)}
          disabled={disabled}
          onValueChange={(index) => onChange(Number(index))}
        />
      )}
    </span>
  );
}
