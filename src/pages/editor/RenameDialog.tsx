import { useId, useState, type FormEvent } from 'react';
import { presetNameProblems } from '../../session';
import { t } from '../../strings';
import { Dialog } from '../../ui/Dialog';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';

type RenameDialogProps = {
  index: number;
  names: readonly string[];
  /** Resolves to whether the pedal took the name. */
  onRename: (name: string) => Promise<boolean>;
  onClose: () => void;
};

export function RenameDialog({ index, names, onRename, onClose }: RenameDialogProps) {
  const current = names[index] ?? '';
  const [name, setName] = useState(current);
  const [status, setStatus] = useState<'editing' | 'sending' | 'failed'>('editing');
  // An unnamed Preset is not told off before anything is typed.
  const [touched, setTouched] = useState(false);
  const problemsId = useId();
  const problems = presetNameProblems(name, index, names);
  const shown = touched ? problems : [];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (problems.length > 0 || status === 'sending') return;
    if (name.trim() === current) return onClose();
    setStatus('sending');
    if (await onRename(name.trim())) onClose();
    else setStatus('failed');
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t('rename.title')}>
      <form className={styles.renameForm} onSubmit={(event) => void submit(event)}>
        <label className={styles.renameForm}>
          <span className="legend">{t('rename.name')}</span>
          <input
            className={styles.nameField}
            value={name}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={shown.length > 0}
            aria-describedby={problemsId}
            onFocus={(event) => event.target.select()}
            onChange={(event) => {
              setName(event.target.value);
              setTouched(true);
              setStatus('editing');
            }}
          />
        </label>
        <div id={problemsId} role="alert" className={styles.problems}>
          {shown.map((problem) => (
            <p key={problem}>{t(`rename.${problem}`)}</p>
          ))}
          {status === 'failed' && <p>{t('rename.failed')}</p>}
        </div>
        <div className={styles.renameKeys}>
          <Key onClick={onClose}>{t('rename.cancel')}</Key>
          <Key type="submit" disabled={status === 'sending'}>
            {t('rename.confirm')}
          </Key>
        </div>
      </form>
    </Dialog>
  );
}
