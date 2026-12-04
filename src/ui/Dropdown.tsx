import * as Select from '@radix-ui/react-select';
import { Key } from './Key';
import styles from './Dropdown.module.css';

type DropdownProps = {
  /** The accessible name of the choice. */
  label: string;
  options: readonly { value: string; label: string }[];
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
};

/** A choice list, styled as a key. */
export function Dropdown({ label, options, value, onValueChange, disabled }: DropdownProps) {
  return (
    <Select.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <Select.Trigger asChild aria-label={label}>
        <Key className={styles.trigger}>
          <Select.Value />
          <Select.Icon />
        </Key>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className={styles.content} position="popper" sideOffset={4}>
          <Select.Viewport>
            {options.map((option) => (
              <Select.Item key={option.value} value={option.value} className={styles.item}>
                <Select.ItemText>{option.label}</Select.ItemText>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
