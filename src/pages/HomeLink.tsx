import { useState, type MouseEvent } from 'react';
import { t } from '../strings';
import { Dialog } from '../ui/Dialog';
import { Key } from '../ui/Key';
import { Lockup } from '../ui/Lockup';
import styles from './HomeLink.module.css';

type HomeLinkProps = {
  /** Leaving would drop the Bluetooth link, so it asks first. */
  pedalConnected?: boolean;
};

/** The lockup as the way to the landing page, in the same tab. */
export function HomeLink({ pedalConnected = false }: HomeLinkProps) {
  const [asking, setAsking] = useState(false);
  // The question lapses if the pedal goes away.
  if (asking && !pedalConnected) setAsking(false);
  const home = import.meta.env.BASE_URL;

  const onClick = (event: MouseEvent) => {
    // A modified click opens another tab or window, and this page stays.
    const staysHere = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
    if (!pedalConnected || staysHere) return;
    event.preventDefault();
    setAsking(true);
  };

  return (
    <>
      <a className={styles.home} href={home} onClick={onClick}>
        <Lockup />
      </a>
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title={t('home.confirm.title')}
        description={t('home.confirm.description')}
      >
        <Key variant="quiet" onClick={() => setAsking(false)}>
          {t('home.confirm.cancel')}
        </Key>
        <Key onClick={() => location.assign(home)}>{t('home.confirm.leave')}</Key>
      </Dialog>
    </>
  );
}
