/** The Tuner, in place of the knob panel (spec §7). */
import { TUNER_REFERENCE, type Tuner, type TunerSettings } from '../../codec';
import { t } from '../../strings';
import { Key } from '../../ui/Key';
import { Knob } from '../../ui/Knob';
import styles from './Editor.module.css';
import { useEscape } from './useEscape';

/** Cents to either side of the note. */
const RANGE = 50;
const TICKS = [-RANGE, -RANGE / 2, 0, RANGE / 2, RANGE];
const along = (cents: number) => `${50 + (cents / RANGE) * 50}%`;

const signed = (n: number, digits: number) => {
  const size = Math.abs(n).toFixed(digits);
  const sign = Number(size) === 0 ? '' : n > 0 ? '+' : '−';
  return `${sign}${size}`;
};

type TunerPanelProps = {
  tuner: Tuner;
  onChange: (change: TunerSettings) => void;
  onClose: () => void;
};

export function TunerPanel({ tuner, onChange, onClose }: TunerPanelProps) {
  const { reading, reference, muted } = tuner;
  const cents = reading && Math.min(RANGE, Math.max(-RANGE, reading.cents));
  const text =
    cents === null ? t('tuner.noNote') : t('tuner.centsValue', { value: signed(cents, 1) });

  useEscape(onClose);

  return (
    <section className={styles.tuner} aria-labelledby="tuner-panel">
      <h2 id="tuner-panel" className="legend">
        {t('tuner.title')}
      </h2>
      <div className={`readout ${styles.tunerNote}`} data-testid="tuner-note">
        {reading?.note ?? t('unit.none')}
      </div>
      <div
        className={styles.tunerScale}
        role="meter"
        aria-label={t('tuner.cents')}
        aria-valuemin={-RANGE}
        aria-valuemax={RANGE}
        aria-valuenow={cents ?? 0}
        aria-valuetext={text}
      >
        {TICKS.map((tick) => (
          <span
            key={tick}
            className={styles.tunerTick}
            data-centre={tick === 0 || undefined}
            style={{ left: along(tick) }}
          />
        ))}
        {cents !== null && <span className={styles.tunerNeedle} style={{ left: along(cents) }} />}
      </div>
      <div className={`readout ${styles.tunerEnds}`} aria-hidden="true">
        <span>{signed(-RANGE, 0)}</span>
        <span>{signed(RANGE, 0)}</span>
      </div>
      <div className={`readout ${styles.tunerCents}`} data-testid="tuner-cents">
        {text}
      </div>
      <div className={styles.controls}>
        <Knob
          label={t('tuner.reference')}
          value={Math.round(reference)}
          min={TUNER_REFERENCE.min}
          max={TUNER_REFERENCE.max}
          step={1}
          format={(v) => t('unit.hz', { value: String(v) })}
          onChange={(value) => onChange({ reference: value })}
        />
        <Key
          role="switch"
          aria-checked={muted}
          aria-label={t('tuner.mute')}
          variant={muted ? 'lit' : 'sunk'}
          onClick={() => onChange({ muted: !muted })}
        >
          {t('tuner.mute')}: {t(muted ? 'chain.on' : 'chain.off')}
        </Key>
      </div>
    </section>
  );
}
