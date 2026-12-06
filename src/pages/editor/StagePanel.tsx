/** The controls of the selected stage (spec §6). */
import {
  CAB_RANGES,
  CAPTURE_DB,
  captureDbToRaw,
  SLOTS_PER_BANK,
  type AmpKnob,
  type CabName,
  type CabSettings,
  type Library,
} from '../../codec';
import type { Action, LivePreset, PresetSettings } from '../../session';
import { t } from '../../strings';
import { Dropdown } from '../../ui/Dropdown';
import { Key } from '../../ui/Key';
import { Knob } from '../../ui/Knob';
import styles from './Editor.module.css';
import { FxPanel } from './FxPanel';
import { ParamCell, ParamCluster } from './ParamCell';
import { LibraryLoadDialog, useLibraryPick } from './LibraryLoad';
import { SlotPicker } from './SlotPicker';
import { stageName, type StageId } from './stages';

export type PanelProps = {
  preset: LivePreset;
  disabled: boolean;
  /** The Stored Settings of the Loaded Preset as they are now; `null` if unknown. */
  storedSettings: () => PresetSettings | null;
  onEdit: (action: Action) => void;
};

type StagePanelProps = PanelProps & {
  stage: StageId;
  /** `null` until read. */
  library: Library | null;
  captureSlots: readonly string[] | null;
  /** What ending the Capture's bypass goes back to. */
  lastCaptureSlot: number;
  cabSlots: readonly CabName[] | null;
  cabSettings: CabSettings | null;
  /** The same for the Cab/IR. */
  lastCabSlot: number;
};

export function StagePanel({
  stage,
  library,
  captureSlots,
  lastCaptureSlot,
  cabSlots,
  cabSettings,
  lastCabSlot,
  ...props
}: StagePanelProps) {
  switch (stage) {
    case 'gate':
      return <GatePanel {...props} />;
    case 'capture':
      return (
        <CapturePanel
          {...props}
          library={library}
          slots={captureSlots}
          lastSlot={lastCaptureSlot}
        />
      );
    case 'amp':
      return <AmpPanel {...props} />;
    case 'cab':
      return (
        <CabPanel
          {...props}
          library={library}
          slots={cabSlots}
          settings={cabSettings}
          lastSlot={lastCabSlot}
        />
      );
    default:
      // Another FX Block closes an open entry field and ends a drag.
      return <FxPanel key={stage} {...props} block={stage} />;
  }
}

function GatePanel({ preset, disabled, storedSettings, onEdit }: PanelProps) {
  const { enabled, reduction } = preset.gate;

  const toggle = () => onEdit({ type: 'setGateEnabled', on: !enabled });
  const reduce = (percent: number) => onEdit({ type: 'setGateReduction', percent });

  return (
    <>
      <div className={styles.strip}>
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
      </div>
      <div className={styles.params}>
        <ParamCell>
          <Knob
            label={t('gate.reduction')}
            size="large"
            value={reduction ?? 0}
            min={0}
            max={100}
            step={1}
            // The pedal may report no percentage.
            format={(v) =>
              reduction === null ? t('unit.none') : t('unit.percent', { value: String(v) })
            }
            disabled={disabled}
            resetValue={() => storedSettings()?.gate.reduction ?? null}
            onChange={reduce}
          />
        </ParamCell>
      </div>
    </>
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
  library: Library | null;
  slots: readonly string[] | null;
  lastSlot: number;
};

function CapturePanel({
  preset,
  library,
  slots,
  lastSlot,
  disabled,
  storedSettings,
  onEdit,
}: CapturePanelProps) {
  const { slot, name, volumeDb } = preset.capture;
  const bypassed = slot === null;

  const banks = Array.from(
    { length: Math.ceil((slots?.length ?? 0) / SLOTS_PER_BANK) },
    (_, b) => ({
      label: t('capture.bank', { bank: String(b + 1) }),
      names: slots!.slice(b * SLOTS_PER_BANK, (b + 1) * SLOTS_PER_BANK),
      before: b * SLOTS_PER_BANK,
    }),
  );

  const choose = (next: number | null) =>
    onEdit(next === null ? { type: 'bypassCapture' } : { type: 'selectCaptureSlot', slot: next });
  const turn = (db: number) => onEdit({ type: 'setCaptureVolume', db });
  const { groups, pick, loading, done } = useLibraryPick(
    {
      factory: { label: t('library.factory'), names: library?.factoryCaptures ?? [] },
      user: { label: t('library.user'), names: library?.userCaptures ?? [] },
    },
    choose,
  );

  return (
    <>
      <div className={styles.strip}>
        <SlotPicker
          label={t('capture.slot')}
          // A Capture taken straight from the Library is in no Capture Slot.
          current={
            bypassed
              ? t('capture.bypassed')
              : typeof slot === 'number'
                ? `${slot} ${name ?? ''}`
                : (name ?? '')
          }
          banks={banks}
          slot={slot}
          libraryGroups={groups}
          disabled={disabled}
          onSlot={choose}
          onBypass={() => choose(null)}
          onLibrary={pick}
        />
        <Key
          aria-pressed={bypassed}
          disabled={disabled}
          onClick={() => choose(bypassed ? lastSlot : null)}
        >
          {t('capture.bypass')}
        </Key>
      </div>
      <div className={styles.params}>
        <ParamCell>
          <Knob
            label={t('capture.volume')}
            size="large"
            value={shownDb(volumeDb)}
            min={CAPTURE_DB.min}
            max={CAPTURE_DB.max}
            step={0.5}
            bipolar
            format={(v) => t('unit.db', { value: v.toFixed(1) })}
            disabled={disabled}
            resetValue={() => {
              const db = storedSettings()?.capture.volumeDb;
              // Stored Settings are rounded: the pedal's own value tells whether they differ.
              if (db === undefined || captureDbToRaw(db) === captureDbToRaw(volumeDb)) return null;
              return shownDb(db);
            }}
            onChange={turn}
          />
        </ParamCell>
      </div>
      {loading && (
        <LibraryLoadDialog
          warning={t('library.captureWarning', { name: loading.name })}
          // As DrD85 V3.0 does: a Capture is loaded only while the Capture is on.
          refusal={bypassed ? t('library.captureOff') : null}
          slots={slots ?? []}
          initialSlot={typeof slot === 'number' ? slot : lastSlot}
          disabled={disabled}
          onLoad={(into) => onEdit({ type: 'loadCaptureSlot', slot: into, item: loading })}
          onClose={done}
        />
      )}
    </>
  );
}

/** The mics of the guitar cabs, for a pedal that names none (spec §6). */
const CAB_MICS = ['Condenser 184', 'Condenser 414', 'Dynamic 421', 'Dynamic 57', 'Ribbon 160'];
const CAB_POSITIONS = ['1', '2', '3', '4', '5', '6'];

const plainOptions = (values: readonly string[]) =>
  values.map((value) => ({ value, label: value }));

type CabKnobProps = {
  label: string;
  /** `null` while it is not known. */
  value: number | null;
  range: { min: number; max: number };
  step: number;
  unit: 'unit.db' | 'unit.hz';
  size?: 'large' | 'small';
  disabled: boolean;
  /** `null` while there is no stored value for it. */
  storedValue: () => number | null;
  onChange: (value: number) => void;
};

function CabKnob({
  label,
  value,
  range,
  step,
  unit,
  size,
  disabled,
  storedValue,
  onChange,
}: CabKnobProps) {
  // Read back through the pedal's curve, a value comes a hair off the step.
  const decimals = step < 1 ? 1 : 0;
  const onGrid = (raw: number) => Number(raw.toFixed(decimals));
  return (
    <ParamCell>
      <Knob
        label={label}
        size={size}
        value={value === null ? range.min : onGrid(value)}
        min={range.min}
        max={range.max}
        step={step}
        bipolar={unit === 'unit.db'}
        format={(v) => (value === null ? t('unit.none') : t(unit, { value: v.toFixed(decimals) }))}
        disabled={disabled || value === null}
        resetValue={() => {
          const stored = storedValue();
          return stored === null ? null : onGrid(stored);
        }}
        onChange={onChange}
      />
    </ParamCell>
  );
}

type CabPanelProps = PanelProps & {
  library: Library | null;
  slots: readonly CabName[] | null;
  settings: CabSettings | null;
  lastSlot: number;
};

function CabPanel({
  preset,
  library,
  slots,
  settings,
  lastSlot,
  disabled,
  storedSettings,
  onEdit,
}: CabPanelProps) {
  const { slot, name } = preset.cabIr;
  /** Stored values are those of one Cab Slot: none apply once another is in use. */
  const storedCabValue = (key: 'level' | 'highPass' | 'lowPass') => () => {
    const held = storedSettings()?.cabIr;
    // Straight from the Library, only the name tells one Cab/IR from another.
    const same = held?.slot === slot && (typeof slot === 'number' || held.name === name);
    return same ? held[key] : null;
  };
  const bypassed = slot === null;
  const shown = bypassed ? null : settings;
  // Only a factory cab has them; a user IR has no mic.
  const factory = shown?.factory ?? null;

  const choose = (next: number) => onEdit({ type: 'selectCabSlot', slot: next });
  const place = (change: { mic?: string; position?: number }) => {
    if (!factory || typeof slot !== 'number') return;
    const { libraryIndex: index, name: cab, mic, position } = factory;
    onEdit({ type: 'setCabMic', slot, index, name: cab, mic, position, ...change });
  };
  // A cab straight from the Library is in no Cab Slot to load it into again.
  const noSlot = disabled || typeof slot !== 'number';
  const mics = shown?.mics.length ? shown.mics : CAB_MICS;
  const slotNames = (slots ?? []).map(({ shortName }) => shortName);
  const { groups, pick, loading, done } = useLibraryPick(
    {
      factory: { label: t('library.factoryCabs'), names: library?.factoryCabs ?? [] },
      user: { label: t('library.userIrs'), names: library?.userIrs ?? [] },
    },
    choose,
  );

  return (
    <>
      <div className={styles.strip}>
        <SlotPicker
          label={t('cab.slot')}
          // A Cab/IR taken straight from the Library is in no Cab Slot.
          current={
            bypassed
              ? t('cab.bypassed')
              : typeof slot === 'number'
                ? `${slot} ${name ?? ''}`
                : (name ?? '')
          }
          banks={[{ label: null, names: slotNames, before: 0 }]}
          slot={slot}
          libraryGroups={groups}
          disabled={disabled}
          onSlot={choose}
          onBypass={() => choose(0)}
          onLibrary={pick}
        />
        <Key
          aria-pressed={bypassed}
          disabled={disabled}
          onClick={() => choose(bypassed ? lastSlot : 0)}
        >
          {t('cab.bypass')}
        </Key>
      </div>
      <div className={styles.params}>
        {factory && (
          <ParamCluster name={t('cab.placement')}>
            <ParamCell legend={t('cab.mic')}>
              <Dropdown
                label={t('cab.mic')}
                options={plainOptions(mics.includes(factory.mic) ? mics : [...mics, factory.mic])}
                value={factory.mic}
                disabled={noSlot}
                onValueChange={(mic) => place({ mic })}
              />
            </ParamCell>
            <ParamCell legend={t('cab.position')}>
              <Dropdown
                label={t('cab.position')}
                options={plainOptions(CAB_POSITIONS)}
                value={String(factory.position)}
                disabled={noSlot}
                onValueChange={(position) => place({ position: Number(position) })}
              />
            </ParamCell>
          </ParamCluster>
        )}
        <ParamCluster name={t('cab.filter')}>
          <CabKnob
            label={t('cab.highPass')}
            value={shown?.highPass ?? null}
            range={CAB_RANGES.highPass}
            step={1}
            unit="unit.hz"
            disabled={disabled}
            storedValue={storedCabValue('highPass')}
            onChange={(hz) => onEdit({ type: 'setCabHighPass', hz })}
          />
          <CabKnob
            label={t('cab.lowPass')}
            value={shown?.lowPass ?? null}
            range={CAB_RANGES.lowPass}
            step={1}
            unit="unit.hz"
            disabled={disabled}
            storedValue={storedCabValue('lowPass')}
            onChange={(hz) => onEdit({ type: 'setCabLowPass', hz })}
          />
        </ParamCluster>
        <ParamCluster>
          <CabKnob
            label={t('cab.level')}
            size="large"
            value={shown?.level ?? null}
            range={CAB_RANGES.level}
            step={0.1}
            unit="unit.db"
            disabled={disabled}
            storedValue={storedCabValue('level')}
            onChange={(db) => onEdit({ type: 'setCabLevel', db })}
          />
        </ParamCluster>
      </div>
      {loading && (
        <LibraryLoadDialog
          warning={t('library.cabWarning', { name: loading.name })}
          refusal={null}
          slots={slotNames}
          initialSlot={typeof slot === 'number' ? slot : lastSlot}
          disabled={disabled}
          onLoad={(into) => onEdit({ type: 'loadCabSlot', slot: into, item: loading })}
          onClose={done}
        />
      )}
    </>
  );
}

/** Raw 0–255 reads as 0–10. */
const AMP_SCALE = {
  toDisplay: (raw: number) => raw / 25.5,
  fromDisplay: (shown: number) => shown * 25.5,
};

function AmpPanel({ preset, disabled, storedSettings, onEdit }: PanelProps) {
  const knob = (name: AmpKnob, size: 'large' | 'small') => (
    <ParamCell key={name}>
      <Knob
        label={t(`amp.${name}`)}
        size={size}
        value={preset.amp[name]}
        min={0}
        max={255}
        step={1}
        mapping={AMP_SCALE}
        format={(v) => v.toFixed(1)}
        disabled={disabled}
        resetValue={() => storedSettings()?.amp[name] ?? null}
        onChange={(raw) => onEdit({ type: 'setAmpKnob', knob: name, raw })}
      />
    </ParamCell>
  );
  return (
    <div className={styles.params}>
      <ParamCluster>{knob('gain', 'large')}</ParamCluster>
      <ParamCluster name={t('amp.tone')}>
        {(['bass', 'mid', 'treble'] as const).map((name) => knob(name, 'small'))}
      </ParamCluster>
      <ParamCluster>{knob('level', 'large')}</ParamCluster>
    </div>
  );
}
