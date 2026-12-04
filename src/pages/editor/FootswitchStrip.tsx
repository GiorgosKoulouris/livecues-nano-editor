/**
 * The Footswitch Slots under the Preset list, and the Experimental Action that
 * assigns a Preset to one (spec §4, §8).
 */
import { useId, useState } from 'react';
import { FOOTSWITCHES, type Footswitches } from '../../codec';
import type { Session } from '../../session';
import { t } from '../../strings';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';
import { useExperimental } from './experimental';
import { PresetChoiceDialog } from './PresetChoiceDialog';
import { presetLabel, slotNumber } from './slotNumber';
import { useEditorState } from './useEditorState';

type FootswitchStripProps = {
  session: Session;
  /** The Unsaved Changes guard. */
  guard: (action: () => void) => void;
};

/** `loaded` is the Loaded Preset when it was asked. */
type Asking = { slot: keyof Footswitches; loaded: number };

export function FootswitchStrip({ session, guard }: FootswitchStripProps) {
  const { footswitches, presetNames, loadedPreset, loadingPreset } = useEditorState(session);
  const { available, exp } = useExperimental('footswitchAssignment');
  const [asking, setAsking] = useState<Asking | null>(null);
  const titleId = useId();

  // The question lapses if the pedal changes the Loaded Preset or goes away, or the
  // action is switched off.
  if (asking && (asking.loaded !== loadedPreset?.index || !available)) setAsking(null);

  if (!footswitches || !presetNames) return null;

  return (
    <section className={styles.footswitches} aria-labelledby={titleId}>
      <p id={titleId} className={`legend ${styles.footswitchTitle}`}>
        {t('footswitch.title')}
      </p>
      <ul>
        {FOOTSWITCHES.map((slot) => {
          const index = footswitches[slot];
          const contents = (
            <>
              <span className="legend">{t(`footswitch.${slot}`)}</span>{' '}
              <span className={styles.number}>{slotNumber(index)}</span>{' '}
              <span className={styles.name}>{presetLabel(presetNames[index])}</span>
            </>
          );
          return (
            <li key={slot}>
              {available ? (
                <Key
                  className={styles.footswitch}
                  exp={exp}
                  title={presetLabel(presetNames[index])}
                  disabled={!loadedPreset || loadingPreset !== null}
                  onClick={() => loadedPreset && setAsking({ slot, loaded: loadedPreset.index })}
                >
                  {contents}
                </Key>
              ) : (
                <div className={styles.footswitch} title={presetLabel(presetNames[index])}>
                  {contents}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {asking && (
        <PresetChoiceDialog
          key={asking.slot}
          title={t('footswitch.assignTitle', { slot: t(`footswitch.${asking.slot}`) })}
          label={t('footswitch.preset')}
          placeholder={t('footswitch.choose')}
          cancel={t('footswitch.cancel')}
          confirm={t('footswitch.assign')}
          names={presetNames}
          exp={exp}
          onChoose={(index) => {
            setAsking(null);
            // The pedal discards Unsaved Changes on an assignment.
            guard(() => session.perform({ type: 'assignFootswitch', slot: asking.slot, index }));
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </section>
  );
}
