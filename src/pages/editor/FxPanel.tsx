/** An FX Block: on/off, its Model and the Model's parameters (spec §6). */
import {
  fxModelById,
  isParamEnabled,
  isSwitchParam,
  knobScaleFor,
  layoutGroups,
  type FxBlock,
  type FxParam,
} from '../../codec';
import { useEffect, useRef, useState } from 'react';
import { lacksValues } from '../../session';
import { t } from '../../strings';
import { Dropdown } from '../../ui/Dropdown';
import { Key } from '../../ui/Key';
import { Knob } from '../../ui/Knob';
import styles from './Editor.module.css';
import { arrangeParams, useRowCapacity } from './fxLayout';
import { ParamCell } from './ParamCell';
import { ModelPicker } from './ModelPicker';
import type { PanelProps } from './StagePanel';
import { stageName } from './stages';

export function FxPanel({
  block,
  preset,
  disabled,
  storedSettings,
  onEdit,
}: PanelProps & { block: FxBlock }) {
  const { enabled, model: modelId, values } = preset.fxBlocks[block];
  const model = fxModelById(modelId);
  // Another FX Block mounts a new panel, which closes the picker.
  const [picking, setPicking] = useState(false);
  const [area, setArea] = useState<HTMLDivElement | null>(null);
  const capacity = useRowCapacity(area);
  const modelKey = useRef<HTMLButtonElement>(null);
  const wasPicking = useRef(false);
  useEffect(() => {
    if (wasPicking.current && !picking) modelKey.current?.focus();
    wasPicking.current = picking;
  }, [picking]);

  if (picking) {
    return (
      <ModelPicker
        block={block}
        current={modelId}
        onPick={(next) => {
          if (next !== modelId) onEdit({ type: 'setFxModel', block, model: next });
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    );
  }

  return (
    <>
      <div className={styles.strip}>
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
        <Key
          ref={modelKey}
          aria-haspopup="listbox"
          disabled={disabled}
          onClick={() => setPicking(true)}
        >
          {t('fx.model')} {model ? model.name : t('chain.unknownModel')}
        </Key>
        {!enabled && <p className={styles.note}>{t('fx.off')}</p>}
        {lacksValues(preset, block) && <p className={styles.note}>{t('fx.reading')}</p>}
      </div>
      {enabled && model && values && (
        <div className={styles.params} ref={setArea}>
          {layoutGroups(model).map((group) => {
            const rows = arrangeParams(
              group.params,
              (i) => model.params[i]!.kind === 'range',
              capacity,
            );
            return (
              <div
                key={group.name}
                className={styles.cluster}
                {...(group.name && { role: 'group', 'aria-label': group.name })}
              >
                {group.name && (
                  <span className={styles.clusterName} aria-hidden="true">
                    {group.name}
                  </span>
                )}
                {rows.map((row) => (
                  <div key={row[0]} className={styles.row}>
                    {row.map((index) => (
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
                          onEdit({
                            type: 'setFxParam',
                            block,
                            model: model.id,
                            param: index,
                            value,
                          })
                        }
                      />
                    ))}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </>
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
      <ParamCell>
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
      </ParamCell>
    );
  }
  const { name, options } = param;
  const on = value === 1;
  return (
    <ParamCell legend={name}>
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
    </ParamCell>
  );
}
