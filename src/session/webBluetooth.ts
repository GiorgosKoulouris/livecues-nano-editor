/**
 * The Nano Cortex over Web Bluetooth.
 *
 * GATT layout and connect steps ported from DrD85/nano-cortex-editor (MIT, Dominik
 * Schmidt) and the AJs Creations protocol notes (MIT, AJs Creations).
 */
import { TransportError, type DeviceTransport, type TransportState } from './transport.ts';

const uuid = (short: string) => `0000${short}-0000-1000-8000-00805f9b34fb`;
export const SERVICES = [uuid('a002'), uuid('a003')];
export const WRITE_CHARACTERISTIC = uuid('c304');
export const NOTIFY_CHARACTERISTIC = uuid('c305');

/** How long each GATT step may take; a first discovery on Windows takes 5–10 s. */
const GATT_TIMEOUT_MS = 12_000;

// The parts of Web Bluetooth used here; TypeScript's DOM library lacks it.
export interface GattCharacteristic extends EventTarget {
  readonly value?: DataView;
  writeValueWithResponse(value: BufferSource): Promise<void>;
  startNotifications(): Promise<unknown>;
}
export interface GattService {
  getCharacteristic(uuid: string): Promise<GattCharacteristic>;
}
export interface GattServer {
  readonly connected: boolean;
  connect(): Promise<GattServer>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<GattService>;
}
export interface BluetoothDeviceLike extends EventTarget {
  readonly gatt?: GattServer;
}
export interface BluetoothLike {
  requestDevice(options: {
    acceptAllDevices: boolean;
    optionalServices: string[];
  }): Promise<BluetoothDeviceLike>;
}

/** `undefined` in a browser without Web Bluetooth. */
export const browserBluetooth = (): BluetoothLike | undefined =>
  (globalThis.navigator as { bluetooth?: BluetoothLike } | undefined)?.bluetooth;

const errorName = (error: unknown) => (error as { name?: string } | null)?.name;

/** A GATT step that fails with `NetworkError` means the pedal would not take the link. */
function gattError(error: unknown): TransportError {
  if (error instanceof TransportError) return error;
  return new TransportError(errorName(error) === 'NetworkError' ? 'inUse' : 'failed', error);
}

function within<T>(step: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new TransportError('unresponsive')), GATT_TIMEOUT_MS);
    step.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

async function characteristics(server: GattServer) {
  let cause: unknown;
  for (const id of SERVICES) {
    try {
      const service = await within(server.getPrimaryService(id));
      return {
        write: await within(service.getCharacteristic(WRITE_CHARACTERISTIC)),
        notify: await within(service.getCharacteristic(NOTIFY_CHARACTERISTIC)),
      };
    } catch (error) {
      if (error instanceof TransportError) throw error;
      cause = error;
    }
  }
  throw gattError(cause);
}

export class WebBluetoothTransport implements DeviceTransport {
  onFrame: DeviceTransport['onFrame'] = null;
  onDisconnect: DeviceTransport['onDisconnect'] = null;
  state: TransportState = 'disconnected';

  private readonly bluetooth: BluetoothLike | undefined;
  private device: BluetoothDeviceLike | null = null;
  private writer: GattCharacteristic | null = null;
  private notifier: GattCharacteristic | null = null;
  /** Counts connection attempts, so that an abandoned one cannot take over. */
  private attempt = 0;
  private lostInSetUp = false;

  constructor(bluetooth: BluetoothLike | undefined = browserBluetooth()) {
    this.bluetooth = bluetooth;
  }

  /** Call from a user gesture: the browser opens its device chooser. */
  async connect(): Promise<void> {
    if (this.state !== 'disconnected') return;
    if (!this.bluetooth) throw new TransportError('unsupported');
    this.state = 'connecting';
    const attempt = ++this.attempt;
    this.lostInSetUp = false;
    const stillWanted = () => {
      if (this.lostInSetUp) throw new TransportError('disconnected');
      if (attempt !== this.attempt) throw new TransportError('cancelled');
    };
    let device: BluetoothDeviceLike | null = null;
    try {
      // Nothing may be awaited before this, or the user gesture is lost.
      device = await this.bluetooth
        .requestDevice({ acceptAllDevices: true, optionalServices: SERVICES })
        .catch((error: unknown) => {
          const cancelled = errorName(error) === 'NotFoundError';
          throw new TransportError(cancelled ? 'cancelled' : 'failed', error);
        });
      stillWanted();
      if (!device.gatt) throw new TransportError('failed');
      device.addEventListener('gattserverdisconnected', this.dropped);
      this.device = device;
      const server = await within(device.gatt.connect());
      stillWanted();
      const { write, notify } = await characteristics(server);
      await within(notify.startNotifications());
      stillWanted();
      notify.addEventListener('characteristicvaluechanged', this.notified);
      this.writer = write;
      this.notifier = notify;
      this.state = 'connected';
    } catch (error) {
      // A half set-up link would keep the pedal's only connection.
      if (attempt === this.attempt) this.release();
      else device?.gatt?.disconnect();
      throw this.lostInSetUp ? new TransportError('disconnected', error) : gattError(error);
    }
  }

  disconnect(): void {
    this.attempt++;
    this.release();
  }

  async write(frame: Uint8Array): Promise<void> {
    if (!this.writer) throw new TransportError('disconnected');
    try {
      await this.writer.writeValueWithResponse(new Uint8Array(frame));
    } catch (error) {
      const connected = this.device?.gatt?.connected;
      throw new TransportError(connected ? 'failed' : 'disconnected', error);
    }
  }

  private release(): void {
    const device = this.device;
    this.notifier?.removeEventListener('characteristicvaluechanged', this.notified);
    device?.removeEventListener('gattserverdisconnected', this.dropped);
    this.device = this.writer = this.notifier = null;
    this.state = 'disconnected';
    device?.gatt?.disconnect();
  }

  private readonly notified = (event: Event) => {
    const value = (event.target as GattCharacteristic).value;
    if (!value) return;
    // A copy: the browser may reuse the buffer.
    this.onFrame?.(new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice());
  };

  private readonly dropped = () => {
    if (this.state === 'connecting') {
      // `connect` fails at its next step and cleans up.
      this.lostInSetUp = true;
      return;
    }
    this.attempt++;
    this.release();
    this.onDisconnect?.();
  };
}
