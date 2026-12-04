import * as Menu from '@radix-ui/react-dropdown-menu';
import type { EditorState } from '../../session';
import { t } from '../../strings';
import { Key } from '../../ui/Key';
import { StateChip } from '../../ui/StateChip';
import type { HelpAnchor } from '../help/anchors';
import { HomeLink } from '../HomeLink';
import { UpdateNotice } from '../UpdateNotice';
import styles from './Editor.module.css';
import { HelpLink } from './HelpLink';
import { useExperimentalSwitch } from './useExperimentalSwitch';

function ConnectionChip({ connection, firmware }: EditorState) {
  if (connection === 'disconnected') {
    return <StateChip shape="ring" tone="red" word={t('chip.disconnected')} />;
  }
  if (connection === 'connecting') {
    return <StateChip shape="triangle" tone="amber" word={t('chip.connecting')} />;
  }
  const word = firmware ? t('chip.connectedFirmware', { version: firmware }) : t('chip.connected');
  return <StateChip shape="disc" tone="green" word={word} lit />;
}

type TopBarProps = {
  state: EditorState;
  demo: boolean;
  /** A brief message about something that happened on the pedal. */
  notice: string | null;
  onTuner: () => void;
  /** The Tempo panel is open. */
  tempoOpen: boolean;
  onTempo: () => void;
  onSnapshots: () => void;
  onReport: () => void;
  onCopyLog: () => void;
  onDisconnect: () => void;
  helpAnchor: HelpAnchor;
};

export function TopBar(props: TopBarProps) {
  const {
    state,
    demo,
    notice,
    onTuner,
    tempoOpen,
    onTempo,
    onSnapshots,
    onReport,
    onCopyLog,
    onDisconnect,
    helpAnchor,
  } = props;
  const experimentalSwitch = useExperimentalSwitch();
  const pedalConnected = !demo && state.connection !== 'disconnected';
  return (
    <header className={styles.topBar}>
      <h1 className="visually-hidden">{t('editor.heading')}</h1>
      <HomeLink pedalConnected={pedalConnected} />
      <Key
        aria-pressed={state.tuner.on}
        disabled={state.connection !== 'connected'}
        onClick={onTuner}
      >
        {t('tuner.title')}
      </Key>
      <Key aria-pressed={tempoOpen} disabled={state.connection !== 'connected'} onClick={onTempo}>
        {t('tempo.title')}
      </Key>
      <div className={styles.chips}>
        <span role="status">
          {notice && <StateChip shape="triangle" tone="amber" word={notice} />}
        </span>
        <UpdateNotice pedalConnected={pedalConnected} />
        {demo && <StateChip shape="square" tone="amber" word={t('chip.demo')} />}
        {state.support === 'untested' && (
          <StateChip shape="triangle" tone="amber" word={t('chip.untested')} />
        )}
        <ConnectionChip {...state} />
      </div>
      <HelpLink anchor={helpAnchor} />
      <Menu.Root>
        <Menu.Trigger asChild>
          <Key variant="quiet" aria-label={t('editor.menu')}>
            <span aria-hidden="true">⋯</span>
          </Key>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content className={styles.menu} align="end" sideOffset={4}>
            <Menu.Item className={styles.menuItem} onSelect={onReport}>
              {t('report.title')}
            </Menu.Item>
            <Menu.Item className={styles.menuItem} onSelect={onCopyLog}>
              {t('editor.copyLog')}
            </Menu.Item>
            {experimentalSwitch.item}
            <Menu.Item
              className={styles.menuItem}
              disabled={state.connection !== 'connected'}
              onSelect={onSnapshots}
            >
              {t('editor.snapshots')}
            </Menu.Item>
            <Menu.Item
              className={styles.menuItem}
              disabled={state.connection === 'disconnected'}
              onSelect={onDisconnect}
            >
              {t('editor.disconnect')}
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      {experimentalSwitch.dialog}
    </header>
  );
}
