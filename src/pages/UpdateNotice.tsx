import { useContext, useState, useSyncExternalStore } from 'react';
import { UpdatesContext } from '../pwa/context';
import { t } from '../strings';
import { Dialog } from '../ui/Dialog';
import { Key } from '../ui/Key';
import { StateChip } from '../ui/StateChip';
import styles from './UpdateNotice.module.css';

type UpdateNoticeProps = {
  /** A reload would drop the Bluetooth link, so it asks first. */
  pedalConnected?: boolean;
  /** Stands in the page's top right corner, for a page without a bar to hold it. */
  corner?: boolean;
};

/** "Update ready", with the Reload that switches to the new version (spec §2). */
export function UpdateNotice({ pedalConnected, corner }: UpdateNoticeProps) {
  const updates = useContext(UpdatesContext);
  const ready = useSyncExternalStore(updates.subscribe, updates.ready);
  const [asking, setAsking] = useState(false);
  return (
    <>
      <span role="status" className={corner ? styles.corner : undefined}>
        {ready && (
          <span className={styles.notice}>
            <StateChip shape="triangle" tone="amber" word={t('update.ready')} />
            <Key
              variant="quiet"
              onClick={() => (pedalConnected ? setAsking(true) : updates.reload())}
            >
              {t('update.reload')}
            </Key>
          </span>
        )}
      </span>
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title={t('update.confirm.title')}
        description={t('update.confirm.description')}
      >
        <Key onClick={() => setAsking(false)}>{t('update.cancel')}</Key>
        <Key
          onClick={() => {
            setAsking(false);
            updates.reload();
          }}
        >
          {t('update.reload')}
        </Key>
      </Dialog>
    </>
  );
}
