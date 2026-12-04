import * as RadixDialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { classNames } from './classNames';
import styles from './Dialog.module.css';

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Shown between the description and the keys. */
  body?: ReactNode;
  /** The keys that answer the dialog. */
  children?: ReactNode;
  /** For a body of long lines. */
  wide?: boolean;
};

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  body,
  children,
  wide,
}: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={styles.overlay} />
        <RadixDialog.Content
          className={classNames(styles.content, wide && styles.wide)}
          // Without a description, Radix needs to be told there is none to point at.
          {...(description ? {} : { 'aria-describedby': undefined })}
        >
          <RadixDialog.Title className={styles.title}>{title}</RadixDialog.Title>
          {description && (
            <RadixDialog.Description className={styles.description}>
              {description}
            </RadixDialog.Description>
          )}
          {body}
          {children && <div className={styles.actions}>{children}</div>}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
