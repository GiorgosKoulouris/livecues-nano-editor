import type { LivePreset } from '../../session';
import { CategoryGlyph } from '../../ui/CategoryGlyph';
import { classNames } from '../../ui/classNames';
import { CategoryStripe } from './CategoryStripe';
import styles from './Editor.module.css';
import { fxCategoryName, stageName, stageOf, type StageId } from './stages';

/** The selected stage's name, and for an FX Block its Model's Category. */
export function PanelHeader({ preset, stage }: { preset: LivePreset; stage: StageId }) {
  const { category, fxCategory } = stageOf(preset, stage);
  return (
    <div className={classNames(styles.panelHeader, category && styles.tinted)}>
      {category && <CategoryStripe category={category} />}
      <h2 id="stage-panel" className="legend">
        {stageName(stage)}
      </h2>
      {category && fxCategory && (
        <span className={classNames('legend', styles.category)}>
          <CategoryGlyph category={category} />
          {fxCategoryName(fxCategory)}
        </span>
      )}
    </div>
  );
}
