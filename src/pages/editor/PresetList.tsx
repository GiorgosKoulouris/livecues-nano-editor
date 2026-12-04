import type { EditorState } from '../../session';
import { t } from '../../strings';
import { classNames } from '../../ui/classNames';
import styles from './Editor.module.css';

type PresetListProps = Pick<
  EditorState,
  'presetNames' | 'loadedPreset' | 'loadingPreset' | 'unsavedChanges'
> & {
  onLoad: (index: number) => void;
};

export function PresetList(props: PresetListProps) {
  const { presetNames, loadedPreset, loadingPreset, unsavedChanges, onLoad } = props;
  return (
    <nav className={styles.presets} aria-label={t('presets.title')}>
      {!presetNames && <p className={styles.reading}>{t('presets.reading')}</p>}
      <ol>
        {presetNames?.map((name, index) => {
          const loaded = loadedPreset?.index === index;
          return (
            <li key={index}>
              <button
                type="button"
                className={styles.preset}
                aria-current={loaded || undefined}
                // Loading the Loaded Preset again would only discard its changes.
                onClick={() => index !== (loadingPreset ?? loadedPreset?.index) && onLoad(index)}
              >
                <span className={styles.number}>{String(index + 1).padStart(2, '0')}</span>{' '}
                <span className={classNames(styles.name, !name && styles.unnamed)}>
                  {name || t('presets.unnamed')}
                </span>
                {loaded && unsavedChanges && (
                  <>
                    {' '}
                    <span aria-hidden="true">*</span>
                    <span className="visually-hidden">{t('presets.unsaved')}</span>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
