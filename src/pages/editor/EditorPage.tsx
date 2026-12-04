import { useState } from 'react';
import type { Session } from '../../session';
import { t } from '../../strings';
import { ConnectScreen } from './ConnectScreen';
import styles from './Editor.module.css';
import { FirmwareDialog } from './FirmwareDialog';
import { HelpLink } from './HelpLink';
import { PresetList } from './PresetList';
import { SignalChain } from './SignalChain';
import { StagePanel } from './StagePanel';
import { stageName, type StageId } from './stages';
import { TopBar } from './TopBar';
import { useBriefNotice } from './useBriefNotice';
import { useEditorState } from './useEditorState';
import { useLivePreset } from './useLivePreset';
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard';

type EditorPageProps = {
  session: Session;
  /** The session talks to the Demo Device. */
  demo: boolean;
  /** Whether the browser has Web Bluetooth. */
  supported: boolean;
  onTryDemo: () => void;
};

export function EditorPage({ session, demo, supported, onTryDemo }: EditorPageProps) {
  const state = useEditorState(session);
  const notice = useBriefNotice(state.notice);
  const { guard, dialog } = useUnsavedChangesGuard(session);
  const [stage, setStage] = useState<StageId>('amp');
  const { loadedPreset } = state;
  const live = useLivePreset(session, state);

  return (
    <div className={styles.editor}>
      <title>{t('editor.title')}</title>
      <TopBar state={state} demo={demo} notice={notice} onDisconnect={() => session.disconnect()} />
      {state.connection === 'connected' ? (
        <div className={styles.workspace}>
          <PresetList
            presetNames={state.presetNames}
            loadedPreset={loadedPreset}
            loadingPreset={state.loadingPreset}
            onLoad={(index) => guard(() => session.perform({ type: 'selectPreset', index }))}
          />
          <main className={styles.main}>
            {live.preset && (
              <>
                <SignalChain preset={live.preset} selected={stage} onSelect={setStage} />
                <section className={styles.panel} aria-labelledby="stage-panel">
                  <h2 id="stage-panel" className="legend">
                    {stageName(stage)}
                  </h2>
                  <StagePanel
                    // Another Preset closes an open entry field and ends a drag.
                    key={live.preset.index}
                    stage={stage}
                    preset={live.preset}
                    captureSlots={state.captureSlots}
                    lastCaptureSlot={live.lastCaptureSlot}
                    // An edit made now would land on the Preset that is on its way.
                    disabled={state.loadingPreset !== null}
                    onEdit={live.edit}
                  />
                </section>
              </>
            )}
          </main>
        </div>
      ) : (
        <ConnectScreen
          state={state}
          demo={demo}
          supported={supported}
          onConnect={() => void session.connect()}
          onTryDemo={onTryDemo}
        />
      )}
      <footer className={styles.footer}>
        <span data-testid="version">
          {t('editor.footer.version', { version: __APP_VERSION__ })}
        </span>
        <span>{t('editor.footer.disclaimer')}</span>
        <HelpLink />
      </footer>
      <FirmwareDialog firmware={state.firmware} support={state.support} />
      {dialog}
    </div>
  );
}
