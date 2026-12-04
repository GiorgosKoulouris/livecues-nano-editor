/** Tempo and, from 2.3, the Metronome, in place of the knob panel (spec §7). */
import { useEffect, useRef } from 'react';
import {
  METRONOME_NOTES,
  METRONOME_SOUNDS,
  METRONOME_VOLUME,
  tempoRange,
  TIME_SIGNATURES,
  uses23Encodings,
  type Metronome,
} from '../../codec';
import type { EditorState, Session } from '../../session';
import { t } from '../../strings';
import { Dropdown } from '../../ui/Dropdown';
import { Key } from '../../ui/Key';
import { Knob } from '../../ui/Knob';
import styles from './Editor.module.css';
import { tapTempo } from './tapTempo';
import { useEscape } from './useEscape';

type TempoPanelProps = {
  session: Session;
  state: EditorState;
  onClose: () => void;
};

const SCOPES = [
  { global: false, label: 'tempo.preset' },
  { global: true, label: 'tempo.global' },
] as const;

const CHOICES = [
  { key: 'timeSignature', label: 'metronome.timeSignature', options: TIME_SIGNATURES },
  { key: 'note', label: 'metronome.note', options: METRONOME_NOTES },
  {
    key: 'sound',
    label: 'metronome.sound',
    options: METRONOME_SOUNDS.map((sound) => t(`metronome.sound.${sound}`)),
  },
] as const;

export function TempoPanel({ session, state, onClose }: TempoPanelProps) {
  const { tempo, metronome, firmware, loadingPreset } = state;
  const taps = useRef<number[]>([]);
  useEscape(onClose);
  // However the panel goes, what is pending is written at once.
  useEffect(() => () => session.endTempo(), [session]);

  const known = tempo !== null && firmware !== null;
  const disabled = !known || tempo.externalClock || loadingPreset !== null;
  const range = tempoRange(firmware ?? '');
  const bpm = tempo?.bpm ?? range.min;
  const change = (next: Partial<Metronome>) => session.setMetronome(next);

  const tap = () => {
    const tapped = tapTempo(taps.current, performance.now());
    if (tapped !== null) session.setTempo(tapped, 'tap');
  };

  return (
    <section className={styles.tempo} aria-labelledby="tempo-panel">
      <h2 id="tempo-panel" className="legend">
        {t('tempo.title')}
      </h2>
      {!known && <p>{t('tempo.reading')}</p>}
      {tempo?.externalClock && <p className={styles.fileNotes}>{t('tempo.externalClock')}</p>}
      <div className={styles.controls}>
        <Knob
          label={t('tempo.bpm')}
          value={bpm}
          min={range.min}
          max={range.max}
          step={1}
          // The pedal keeps decimals.
          format={(v) => t('tempo.bpmValue', { value: String(Math.round(v * 10) / 10) })}
          disabled={disabled}
          onChange={(value) => session.setTempo(value, 'step')}
          onCommit={(value, by) => {
            if (by === 'drag') session.setTempo(value, 'release');
            if (by === 'typed') session.setTempo(value, 'enter');
          }}
        />
        <Key disabled={disabled} onClick={tap}>
          {t('tempo.tap')}
        </Key>
        <div role="group" aria-label={t('tempo.scope')} className={styles.controls}>
          {SCOPES.map(({ global, label }) => (
            <Key
              key={label}
              aria-pressed={tempo?.global === global}
              disabled={disabled}
              onClick={() => session.setTempoMode(global)}
            >
              {t(label)}
            </Key>
          ))}
        </div>
      </div>
      {firmware !== null && uses23Encodings(firmware) && (
        <section aria-labelledby="metronome-panel" className={styles.metronome}>
          <h3 id="metronome-panel" className="legend">
            {t('metronome.title')}
          </h3>
          <div className={styles.controls}>
            <Key
              role="switch"
              aria-checked={!metronome.muted}
              aria-label={t('metronome.title')}
              variant={metronome.muted ? 'sunk' : 'lit'}
              disabled={disabled}
              onClick={() => change({ muted: !metronome.muted })}
            >
              {t('metronome.title')}: {t(metronome.muted ? 'chain.off' : 'chain.on')}
            </Key>
            <Knob
              label={t('metronome.volume')}
              value={metronome.volume}
              min={METRONOME_VOLUME.min}
              max={METRONOME_VOLUME.max}
              step={0.5}
              bipolar
              format={(v) => t('unit.db', { value: v.toFixed(1) })}
              disabled={disabled}
              onChange={(volume) => change({ volume })}
            />
            {CHOICES.map(({ key, label, options }) => (
              <div key={key} className={styles.param}>
                <span className="legend" aria-hidden="true">
                  {t(label)}
                </span>
                <Dropdown
                  label={t(label)}
                  options={options.map((option, i) => ({ value: String(i), label: option }))}
                  value={String(metronome[key])}
                  disabled={disabled}
                  onValueChange={(value) => change({ [key]: Number(value) })}
                />
              </div>
            ))}
          </div>
          <p className={styles.note}>{t('metronome.copy')}</p>
        </section>
      )}
    </section>
  );
}
