/** One Parameter of a stage: its legend, its control and any readout, in a cell of fixed width. */
import type { ReactNode } from 'react';
import styles from './Editor.module.css';

/**
 * A knob draws its own legend and readout. Give `legend` for a control that has none, so
 * that every cell's legend shares one top line.
 */
export function ParamCell({ legend, children }: { legend?: string; children: ReactNode }) {
  return (
    <div className={styles.cell} data-cell>
      {legend !== undefined && (
        <span className="legend" aria-hidden="true">
          {legend}
        </span>
      )}
      {children}
    </div>
  );
}

/**
 * A faceplate's cluster: a rule, optionally named, over its Parameters. An unnamed one keeps
 * the rule so that every cluster's legends share a line.
 */
export function ParamCluster({ name, children }: { name?: string; children: ReactNode }) {
  return (
    <div className={styles.cluster} {...(name && { role: 'group', 'aria-label': name })}>
      <span className={styles.clusterName} aria-hidden="true">
        {name}
      </span>
      <div className={styles.row}>{children}</div>
    </div>
  );
}
