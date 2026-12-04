import type { LivePreset } from '../../session';
import { t } from '../../strings';
import { CATEGORY_NAMES } from '../../ui/categories';
import { Key } from '../../ui/Key';
import { StateChip } from '../../ui/StateChip';
import { CategoryStripe } from './CategoryStripe';
import styles from './Editor.module.css';
import { stageName, stageOf, STAGES, type StageId } from './stages';

type SignalChainProps = {
  preset: LivePreset;
  selected: StageId;
  onSelect: (stage: StageId) => void;
};

export function SignalChain({ preset, selected, onSelect }: SignalChainProps) {
  return (
    <ol className={styles.chain} aria-label={t('chain.title')}>
      {STAGES.map((id) => {
        const { on, model, category } = stageOf(preset, id);
        return (
          <li key={id}>
            <Key
              variant="quiet"
              className={styles.stage}
              aria-current={id === selected || undefined}
              onClick={() => onSelect(id)}
            >
              {category && (
                <>
                  <CategoryStripe category={category} />
                  {/* The tint alone would not say it. */}
                  <span className="visually-hidden">{t(CATEGORY_NAMES[category])}</span>
                </>
              )}
              <span>{stageName(id)}</span>
              {model && <span className={styles.model}>{model}</span>}
              <StateChip
                shape={on ? 'disc' : 'ring'}
                tone={on ? 'green' : 'red'}
                word={t(on ? 'chain.on' : 'chain.off')}
                lit={on}
              />
            </Key>
          </li>
        );
      })}
    </ol>
  );
}
