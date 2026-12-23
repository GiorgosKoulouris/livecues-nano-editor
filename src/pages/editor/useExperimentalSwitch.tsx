/** The menu's Experimental actions switch, and the warning before its first use. */
import * as Menu from '@radix-ui/react-dropdown-menu';
import { useState } from 'react';
import { t } from '../../strings';
import { Dialog } from '../../ui/Dialog';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';
import { experimental, useExperimentalChoice } from './experimental';

/**
 * `item` goes in the menu; `dialog` outside it, as the menu closes on a choice. Both
 * are `null` while no action is experimental.
 */
export function useExperimentalSwitch() {
  const { on, confirmed, set } = useExperimentalChoice();
  const [asking, setAsking] = useState(false);

  if (experimental.size === 0) return { item: null, dialog: null };

  const item = (
    <Menu.CheckboxItem
      className={styles.menuItem}
      checked={on}
      onCheckedChange={(next) => (next && !confirmed ? setAsking(true) : set(next))}
    >
      {t('experimental.switch')}
      <span className="legend" aria-hidden="true">
        {t(on ? 'chain.on' : 'chain.off')}
      </span>
    </Menu.CheckboxItem>
  );

  const dialog = (
    <Dialog
      open={asking}
      onOpenChange={setAsking}
      title={t('experimental.title')}
      description={t('experimental.description')}
    >
      <Key onClick={() => setAsking(false)}>{t('experimental.cancel')}</Key>
      <Key
        variant="danger"
        onClick={() => {
          set(true);
          setAsking(false);
        }}
      >
        {t('experimental.confirm')}
      </Key>
    </Dialog>
  );

  return { item, dialog };
}
