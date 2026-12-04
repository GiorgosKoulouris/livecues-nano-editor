import * as Select from '@radix-ui/react-select';
import type { ReactNode } from 'react';
import { Key } from './Key';
import styles from './Dropdown.module.css';

type Option = { value: string; label: string };
/** `icon` stands before the group's label and is not read out. */
type Group = { label: string; icon?: ReactNode; options: readonly Option[] };

const item = (option: Option) => (
  <Select.Item key={option.value} value={option.value} className={styles.item}>
    <Select.ItemText>{option.label}</Select.ItemText>
  </Select.Item>
);

type DropdownProps = {
  /** The accessible name of the choice. */
  label: string;
  options: readonly (Option | Group)[];
  /** Empty for no choice, which shows the placeholder. */
  value: string;
  placeholder?: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
};

/** A choice list, styled as a key. */
export function Dropdown({
  label,
  options,
  value,
  placeholder,
  onValueChange,
  disabled,
}: DropdownProps) {
  return (
    <Select.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <Select.Trigger asChild aria-label={label}>
        <Key className={styles.trigger}>
          <Select.Value placeholder={placeholder} />
          <Select.Icon />
        </Key>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className={styles.content} position="popper" sideOffset={4}>
          <Select.Viewport>
            {options.map((option) =>
              'options' in option ? (
                <Select.Group key={option.label}>
                  <Select.Label className={`legend ${styles.group}`}>
                    {option.icon}
                    {option.label}
                  </Select.Label>
                  {option.options.map(item)}
                </Select.Group>
              ) : (
                item(option)
              ),
            )}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
