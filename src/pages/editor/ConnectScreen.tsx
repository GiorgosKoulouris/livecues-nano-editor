import type { EditorState } from '../../session';
import { t } from '../../strings';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';

type ConnectScreenProps = {
  state: EditorState;
  demo: boolean;
  /** Whether the browser has Web Bluetooth. */
  supported: boolean;
  onConnect: () => void;
  onTryDemo: () => void;
};

export function ConnectScreen({
  state,
  demo,
  supported,
  onConnect,
  onTryDemo,
}: ConnectScreenProps) {
  const usable = demo || supported;
  return (
    <main className={styles.connect}>
      {!usable && <p>{t('editor.unsupported')}</p>}
      {state.error && <p role="alert">{t(`connection.error.${state.error}`)}</p>}
      <div className={styles.connectKeys}>
        {usable && (
          <Key variant="lit" disabled={state.connection === 'connecting'} onClick={onConnect}>
            {t('editor.connect')}
          </Key>
        )}
        {!demo && (
          <Key variant={usable ? 'normal' : 'lit'} onClick={onTryDemo}>
            {t('editor.tryDemo')}
          </Key>
        )}
      </div>
      {usable && !demo && <p>{t('editor.connect.reminder')}</p>}
    </main>
  );
}
