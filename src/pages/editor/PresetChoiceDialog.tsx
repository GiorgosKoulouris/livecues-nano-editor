/** A question answered by choosing one of the Presets. */
import { useState } from 'react';
import { Dialog } from '../../ui/Dialog';
import { Dropdown } from '../../ui/Dropdown';
import { Key } from '../../ui/Key';
import styles from './Editor.module.css';
import { presetLabel, slotNumber } from './slotNumber';

type PresetChoiceDialogProps = {
  title: string;
  /** The legend and accessible name of the choice. */
  label: string;
  placeholder: string;
  cancel: string;
  confirm: string;
  names: readonly string[];
  /** A slot that is not offered. */
  except?: number;
  exp: boolean;
  onChoose: (index: number) => void;
  onClose: () => void;
};

export function PresetChoiceDialog(props: PresetChoiceDialogProps) {
  const { title, label, placeholder, names, except, exp, onChoose, onClose } = props;
  const [chosen, setChosen] = useState('');
  const options = names
    .map((name, i) => ({ value: String(i), label: `${slotNumber(i)} ${presetLabel(name)}` }))
    .filter((_, i) => i !== except);

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      body={
        <div className={styles.slotChoice}>
          <span className="legend">{label}</span>
          <Dropdown
            label={label}
            placeholder={placeholder}
            options={options}
            value={chosen}
            onValueChange={setChosen}
          />
        </div>
      }
    >
      <Key onClick={onClose}>{props.cancel}</Key>
      <Key exp={exp} disabled={!chosen} onClick={() => onChoose(Number(chosen))}>
        {props.confirm}
      </Key>
    </Dialog>
  );
}
