/** A session connected to a Demo Device. Needs fake timers. */
import { vi } from 'vitest';
import { Session } from '../session/session.ts';
import { DemoDevice, type DemoOptions } from './device.ts';

/** Lets queued writes, replies and `ms` of timers run. */
export const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

export async function connectedDemo(options?: DemoOptions) {
  const device = new DemoDevice(options);
  const session = new Session(device);
  const connect = async () => {
    await session.connect();
    await wait(2000);
  };
  await connect();
  /** Reads everything afresh. */
  const reconnect = async () => {
    session.disconnect();
    await connect();
  };
  return { device, session, reconnect, state: session.store.getState };
}
