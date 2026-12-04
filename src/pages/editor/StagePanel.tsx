/** The controls of the selected stage (spec §6). */
import {
  CAPTURE_DB,
  captureDbToRaw,
  SLOTS_PER_BANK,
  type AmpKnob,
  type LoadedPreset,
} from '../../codec';
import { t } from '../../strings';
import { Dropdown } from '../../ui/Dropdown';
import { Key } from '../../ui/Key';
import { Knob } from '../../ui/Knob';
import styles from './Editor.module.css';
import { stageName, type StageId } from './stages';
import type { OnEdit } from './useLivePreset';

type PanelProps = {
  preset: LoadedPreset;
  disabled: boolean;
  onEdit: OnEdit;
};

type StagePanelProps = PanelProps & {
  stage: StageId;
  captureSlots: readonly string[] | null;
  /** What ending the Capture's bypass goes back to. */
  lastCaptureSlot: number;
};

export function StagePanel({ stage, captureSlots, lastCaptureSlot, ...props }: StagePanelProps) {
  switch (stage) {
    case 'gate':
      return <GatePanel {...props} />;
    case 'capture':
      return <CapturePanel {...props} slots={captureSlots} lastSlot={lastCaptureSlot} />;
    case 'amp':
      return <AmpPanel {...props} />;
    default:
      return null;
  }
}

function GatePanel({ preset, disabled, onEdit }: PanelProps) {
  const { enabled, reduction } = preset.gate;

  const toggle = () =>
    onEdit('gateEnabled', {
      action: { type: 'setGateEnabled', on: !enabled },
      apply: (p) => ({ ...p, gate: { ...p.gate, enabled: !enabled } }),
    });
  const reduce = (percent: number) =>
    onEdit('gateReduction', {
      action: { type: 'setGateReduction', percent },
      apply: (p) => ({ ...p, gate: { ...p.gate, reduction: percent } }),
    });

  return (
    <div className={styles.controls}>
      <Key
        role="switch"
        aria-checked={enabled}
        aria-label={stageName('gate')}
        variant={enabled ? 'lit' : 'sunk'}
        disabled={disabled}
        onClick={toggle}
      >
        {t(enabled ? 'chain.on' : 'chain.off')}
      </Key>
      <Knob
        label={t('gate.reduction')}
        value={reduction ?? 0}
        min={0}
        max={100}
        step={1}
        // The pedal may report no percentage.
        format={(v) =>
          reduction === null ? t('unit.none') : t('unit.percent', { value: String(v) })
        }
        disabled={disabled}
        onChange={reduce}
      />
    </div>
  );
}

/**
 * The pedal holds Capture Volume in steps finer than the knob's, but off its grid:
 * a read-back that is the pedal's nearest to a half decibel shows as that.
 */
function shownDb(db: number): number {
  const half = Math.round(db * 2) / 2;
  return captureDbToRaw(half) === captureDbToRaw(db) ? half : db;
}

type CapturePanelProps = PanelProps & {
  slots: readonly string[] | null;
  lastSlot: number;
};

function CapturePanel({ preset, slots, lastSlot, disabled, onEdit }: CapturePanelProps) {
  const { slot, name, volumeDb } = preset.capture;
  const bypassed = slot === null;

  const banks = Array.from(
    { length: Math.ceil((slots?.length ?? 0) / SLOTS_PER_BANK) },
    (_, b) => ({
      label: t('capture.bank', { bank: String(b + 1) }),
      options: slots!.slice(b * SLOTS_PER_BANK, (b + 1) * SLOTS_PER_BANK).map((slotName, i) => {
        const number = String(b * SLOTS_PER_BANK + i + 1);
        return { value: number, label: `${number} ${slotName}` };
      }),
    }),
  );

  const choose = (next: number | null) =>
    onEdit('captureSlot', {
      action: next === null ? { type: 'bypassCapture' } : { type: 'selectCaptureSlot', slot: next },
      apply: (p) => ({
        ...p,
        capture: {
          ...p.capture,
          bank: next === null ? p.capture.bank : Math.ceil(next / SLOTS_PER_BANK),
          slot: next,
          name: next === null ? null : (slots?.[next - 1] ?? null),
        },
      }),
    });
  const turn = (db: number) =>
    onEdit('captureVolume', {
      action: { type: 'setCaptureVolume', db },
      apply: (p) => ({ ...p, capture: { ...p.capture, volumeDb: db } }),
    });

  return (
    <div className={styles.controls}>
      <Dropdown
        label={t('capture.slot')}
        options={banks}
        value={typeof slot === 'number' ? String(slot) : ''}
        // A Capture taken straight from the Library is in no Capture Slot.
        placeholder={bypassed ? t('capture.bypassed') : (name ?? undefined)}
        disabled={disabled}
        onValueChange={(value) => choose(Number(value))}
      />
      <Key
        aria-pressed={bypassed}
        disabled={disabled}
        onClick={() => choose(bypassed ? lastSlot : null)}
      >
        {t('capture.bypass')}
      </Key>
      <Knob
        label={t('capture.volume')}
        value={shownDb(volumeDb)}
        min={CAPTURE_DB.min}
        max={CAPTURE_DB.max}
        step={0.5}
        bipolar
        format={(v) => t('unit.db', { value: v.toFixed(1) })}
        disabled={disabled}
        onChange={turn}
      />
    </div>
  );
}

/** In the order they are shown. */
const AMP_ORDER: readonly AmpKnob[] = ['gain', 'bass', 'mid', 'treble', 'level'];
/** Raw 0–255 reads as 0–10. */
const AMP_SCALE = {
  toDisplay: (raw: number) => raw / 25.5,
  fromDisplay: (shown: number) => shown * 25.5,
};

function AmpPanel({ preset, disabled, onEdit }: PanelProps) {
  return (
    <div className={styles.controls}>
      {AMP_ORDER.map((knob) => (
        <Knob
          key={knob}
          label={t(`amp.${knob}`)}
          value={preset.amp[knob]}
          min={0}
          max={255}
          step={1}
          mapping={AMP_SCALE}
          format={(v) => v.toFixed(1)}
          disabled={disabled}
          onChange={(raw) =>
            onEdit(`amp:${knob}`, {
              action: { type: 'setAmpKnob', knob, raw },
              apply: (p) => ({ ...p, amp: { ...p.amp, [knob]: raw } }),
            })
          }
        />
      ))}
    </div>
  );
}
