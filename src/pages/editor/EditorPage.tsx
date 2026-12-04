import { useState } from 'react';
import type { Session } from '../../session';
import { t } from '../../strings';
import { Version } from '../Version';
import { ConnectScreen } from './ConnectScreen';
import styles from './Editor.module.css';
import { FirmwareDialog } from './FirmwareDialog';
import { FootswitchStrip } from './FootswitchStrip';
import { HelpLink } from './HelpLink';
import { PanelHeader } from './PanelHeader';
import { PresetKeys } from './PresetKeys';
import { PresetList } from './PresetList';
import { SignalChain } from './SignalChain';
import { StagePanel } from './StagePanel';
import { TempoPanel } from './TempoPanel';
import type { StageId } from './stages';
import { TopBar } from './TopBar';
import { TunerPanel } from './TunerPanel';
import { useBriefNotice } from './useBriefNotice';
import { useDiagnostics } from './useDiagnostics';
import { useEditorState } from './useEditorState';
import { useLastCabSlot } from './useLastCabSlot';
import { useLastCaptureSlot } from './useLastCaptureSlot';
import { usePresetListActions } from './usePresetListActions';
import { useSnapshots } from './useSnapshots';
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
  const diagnostics = useDiagnostics(session);
  const { guard, dialog } = useUnsavedChangesGuard(session);
  const snapshots = useSnapshots(session, guard);
  const listActions = usePresetListActions(session, guard);
  const [stage, setStage] = useState<StageId>('amp');
  const { loadedPreset } = state;
  const [tempoOpen, setTempoOpen] = useState(false);
  // The Tuner, also one switched on at the pedal, takes the Tempo panel's place.
  if (tempoOpen && (state.tuner.on || state.connection !== 'connected')) setTempoOpen(false);
  const toggleTempo = () => {
    if (!tempoOpen) session.closeTuner();
    setTempoOpen(!tempoOpen);
  };
  const lastCaptureSlot = useLastCaptureSlot(loadedPreset);
  const lastCabSlot = useLastCabSlot(loadedPreset);
  const helpAnchor = state.error
    ? 'troubleshooting'
    : state.connection !== 'connected'
      ? 'getting-started'
      : state.tuner.on || tempoOpen
        ? 'tuner-and-tempo'
        : 'signal-chain';

  return (
    <div className={styles.editor}>
      <title>{t('editor.title')}</title>
      <TopBar
        state={state}
        demo={demo}
        notice={notice ?? diagnostics.notice}
        onTuner={() => (state.tuner.on ? session.closeTuner() : session.openTuner())}
        tempoOpen={tempoOpen}
        onTempo={toggleTempo}
        onSnapshots={snapshots.open}
        onReport={diagnostics.open}
        onCopyLog={() => void diagnostics.copy()}
        onDisconnect={() => session.disconnect()}
        helpAnchor={helpAnchor}
      />
      {state.connection === 'connected' ? (
        <div className={styles.workspace}>
          <div className={styles.sidebar}>
            <PresetList
              presetNames={state.presetNames}
              loadedPreset={loadedPreset}
              loadingPreset={state.loadingPreset}
              unsavedChanges={state.unsavedChanges}
              onLoad={(index) => guard(() => session.perform({ type: 'selectPreset', index }))}
              onRowAction={listActions.onRowAction}
              onMove={listActions.onMove}
            />
            <FootswitchStrip session={session} guard={guard} />
            <PresetKeys session={session} guard={guard} />
          </div>
          <main className={styles.main}>
            {loadedPreset && (
              <SignalChain preset={loadedPreset} selected={stage} onSelect={setStage} />
            )}
            {state.tuner.on ? (
              <TunerPanel
                tuner={state.tuner}
                onChange={(change) => session.setTuner(change)}
                onClose={() => session.closeTuner()}
              />
            ) : tempoOpen ? (
              <TempoPanel session={session} state={state} onClose={() => setTempoOpen(false)} />
            ) : (
              loadedPreset && (
                <section className={styles.panel} aria-labelledby="stage-panel">
                  <PanelHeader preset={loadedPreset} stage={stage} />
                  <StagePanel
                    // Another Preset closes an open entry field and ends a drag.
                    key={loadedPreset.index}
                    stage={stage}
                    preset={loadedPreset}
                    library={state.library}
                    captureSlots={state.captureSlots}
                    lastCaptureSlot={lastCaptureSlot}
                    cabSlots={state.cabSlots}
                    cabSettings={state.cabSettings}
                    lastCabSlot={lastCabSlot}
                    // An edit made now would land on the Preset that is on its way.
                    disabled={state.loadingPreset !== null}
                    storedSettings={() => session.storedSettings(loadedPreset.index)}
                    onEdit={(action) => session.perform(action)}
                  />
                </section>
              )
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
        <Version />
        <span>{t('editor.footer.disclaimer')}</span>
        <HelpLink anchor={helpAnchor} />
      </footer>
      <FirmwareDialog firmware={state.firmware} support={state.support} />
      {snapshots.dialog}
      {diagnostics.dialog}
      {listActions.dialog}
      {dialog}
    </div>
  );
}
