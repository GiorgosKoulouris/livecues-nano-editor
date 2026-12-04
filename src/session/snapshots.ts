/**
 * Snapshots (spec §8), kept in IndexedDB by the pedal's serial number, the latest
 * `SNAPSHOTS_PER_PEDAL` of each.
 */
import type { StoredPart } from './baseline.ts';
import type { PresetSettings } from './presetSettings.ts';
import type { Session } from './session.ts';

export const SNAPSHOTS_PER_PEDAL = 10;
const DATABASE = 'nanoeditor';
const STORE = 'snapshots';

export type Snapshot = {
  /** The pedal's serial number. */
  pedal: string;
  name: string;
  /** The slot it was in, 0–63. */
  index: number;
  /** Milliseconds since 1970. */
  taken: number;
  firmware: string;
  settings: PresetSettings;
  /** The parts that could not be read; left out when it is complete. */
  missing?: StoredPart[];
};

export type StoredSnapshot = Snapshot & { id: number };

const result = <R>(request: IDBRequest<R>) =>
  new Promise<R>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

async function withStore<R>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => Promise<R>,
): Promise<R> {
  const opening = indexedDB.open(DATABASE, 1);
  opening.onupgradeneeded = () => {
    const store = opening.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    store.createIndex('pedal', 'pedal');
  };
  const database = await result(opening);
  try {
    const transaction = database.transaction(STORE, mode);
    const committed = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    const [value] = await Promise.all([work(transaction.objectStore(STORE)), committed]);
    return value;
  } finally {
    database.close();
  }
}

/** Resolves once it is stored; the pedal's oldest ones beyond the limit go. */
export function addSnapshot(snapshot: Snapshot): Promise<void> {
  return withStore('readwrite', async (store) => {
    await result(store.add(snapshot));
    // Of one pedal, in the order they were added.
    const keys = await result(store.index('pedal').getAllKeys(snapshot.pedal));
    keys.slice(0, -SNAPSHOTS_PER_PEDAL).forEach((key) => store.delete(key));
  });
}

/** The pedal's Snapshots, the latest first. */
export function listSnapshots(pedal: string): Promise<StoredSnapshot[]> {
  return withStore('readonly', async (store) => {
    const all = await result(store.index('pedal').getAll(pedal));
    return (all as StoredSnapshot[]).reverse();
  });
}

/** What a Snapshot of slot `index` would be, if it were taken now. */
export type SnapshotCheck =
  | { kind: 'none' }
  | { kind: 'reading' }
  /** `missing` is empty when it would be complete. */
  | { kind: 'ready'; missing: StoredPart[] };

export function checkSnapshot(session: Session, index: number): SnapshotCheck {
  if (!session.store.getState().serial) return { kind: 'none' };
  if (session.readingStored) return { kind: 'reading' };
  if (!session.storedSettings(index)) return { kind: 'none' };
  return { kind: 'ready', missing: session.missingStored };
}

/** Has `session` take a Snapshot before it overwrites a Preset. */
export function keepSnapshots(session: Session): void {
  session.beforeOverwrite = (index) => takeSnapshot(session, index);
}

/** The `beforeOverwrite` step: does nothing where no Snapshot can be taken. */
export async function takeSnapshot(session: Session, index: number): Promise<void> {
  const load = session.loads;
  await session.storedSettled();
  const { serial, firmware } = session.store.getState();
  const settings = session.storedSettings(index);
  if (session.loads !== load || !serial || !firmware || !settings) return;
  const name = session.presetName(index);
  const lacked = session.missingStored;
  const missing = lacked.length > 0 ? lacked : undefined;
  const about = { pedal: serial, name, index, taken: Date.now(), firmware };
  await addSnapshot({ ...about, settings, ...(missing && { missing }) });
}
