/**
 * A test-only `navigator.bluetooth` backed by the Demo Device (spec §13), so that the
 * end-to-end tests drive the real Web Bluetooth transport. It runs in the page, where
 * the `connectedEditor` fixtures inject it; the app never imports it.
 *
 * The UUIDs are spelled out rather than taken from the transport, so that a wrong one
 * there fails the tests.
 */
import { DemoDevice } from '../../src/demo/device.ts';
import type {
  BluetoothDeviceLike,
  BluetoothLike,
  GattCharacteristic,
  GattServer,
  GattService,
} from '../../src/session/webBluetooth.ts';

const uuid = (short: string) => `0000${short}-0000-1000-8000-00805f9b34fb`;
const SERVICES = [uuid('a002'), uuid('a003')];

const failure = (name: string, message: string) => new DOMException(message, name);

class WriteCharacteristic extends EventTarget implements GattCharacteristic {
  constructor(private readonly bluetooth: FakeBluetooth) {
    super();
  }

  async writeValueWithResponse(value: BufferSource): Promise<void> {
    const { bluetooth } = this;
    if (!bluetooth.server.connected) throw failure('NetworkError', 'GATT Server is disconnected.');
    if (bluetooth.stalling) {
      bluetooth.stalledWrites++;
      return new Promise(() => {});
    }
    const view = ArrayBuffer.isView(value)
      ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
      : new Uint8Array(value);
    await bluetooth.pedal.write(view.slice());
  }

  startNotifications(): Promise<never> {
    return Promise.reject(failure('NotSupportedError', 'C304 does not notify.'));
  }
}

class NotifyCharacteristic extends EventTarget implements GattCharacteristic {
  value?: DataView;
  notifying = false;

  async startNotifications(): Promise<this> {
    this.notifying = true;
    return this;
  }

  writeValueWithResponse(): Promise<never> {
    return Promise.reject(failure('NotSupportedError', 'C305 is not written.'));
  }

  notify(packet: Uint8Array): void {
    if (!this.notifying) return;
    this.value = new DataView(packet.slice().buffer);
    this.dispatchEvent(new Event('characteristicvaluechanged'));
  }
}

class Server implements GattServer {
  connected = false;

  constructor(private readonly bluetooth: FakeBluetooth) {}

  async connect(): Promise<this> {
    await this.bluetooth.pedal.connect();
    this.connected = true;
    return this;
  }

  disconnect(): void {
    if (!this.connected) return;
    this.bluetooth.pedal.disconnect();
    this.bluetooth.unlinked();
  }

  async getPrimaryService(id: string): Promise<GattService> {
    if (!this.connected) throw failure('NetworkError', 'GATT Server is disconnected.');
    if (!this.bluetooth.allowed.includes(id)) {
      throw failure('SecurityError', `${id} was not in optionalServices.`);
    }
    if (!SERVICES.includes(id)) throw failure('NotFoundError', `No service ${id}.`);
    return {
      getCharacteristic: async (characteristic) => {
        if (characteristic === uuid('c304')) return this.bluetooth.writer;
        if (characteristic === uuid('c305')) return this.bluetooth.notifier;
        throw failure('NotFoundError', `No characteristic ${characteristic}.`);
      },
    };
  }
}

class Device extends EventTarget implements BluetoothDeviceLike {
  readonly name = 'Nano Cortex';

  constructor(readonly gatt: Server) {
    super();
  }
}

export class FakeBluetooth implements BluetoothLike {
  /** What happens in the chooser; `none`: no pedal is found, so it gets cancelled. */
  chooser: 'pick' | 'cancel' | 'none' = 'pick';
  /** The pedal behind the link. It keeps its state across connections, until a reload. */
  readonly pedal = new DemoDevice();
  /** Writes that were taken and will never complete. */
  stalledWrites = 0;
  stalling = false;
  allowed: string[] = [];
  readonly server = new Server(this);
  readonly device = new Device(this.server);
  writer = new WriteCharacteristic(this);
  notifier = new NotifyCharacteristic();

  constructor() {
    this.pedal.onFrame = (packet) => this.notifier.notify(packet);
    this.pedal.onDisconnect = () => this.unlinked();
  }

  async requestDevice({
    optionalServices,
  }: Parameters<BluetoothLike['requestDevice']>[0]): Promise<Device> {
    // As Chrome does: the chooser opens only from a click or a key press.
    const { userActivation } = navigator as unknown as { userActivation: { isActive: boolean } };
    if (!userActivation.isActive) throw failure('SecurityError', 'Needs a user gesture.');
    if (this.chooser === 'cancel') {
      throw failure('NotFoundError', 'User cancelled the requestDevice() chooser.');
    }
    if (this.chooser === 'none') {
      throw failure('NotFoundError', 'No Bluetooth devices in range.');
    }
    this.allowed = optionalServices;
    return this.device;
  }

  /** From now until the link ends, writes never complete. */
  stallWrites(): void {
    this.stalling = true;
  }

  /** The link drops, which fires `gattserverdisconnected`. */
  drop(): void {
    this.pedal.drop();
  }

  /** The link ended: the next one starts with fresh characteristics. */
  unlinked(): void {
    this.server.connected = false;
    this.stalling = false;
    this.stalledWrites = 0;
    this.writer = new WriteCharacteristic(this);
    this.notifier = new NotifyCharacteristic();
    this.device.dispatchEvent(new Event('gattserverdisconnected'));
  }
}

const bluetooth = new FakeBluetooth();
Object.defineProperty(Navigator.prototype, 'bluetooth', {
  configurable: true,
  get: () => bluetooth,
});
// The tests reach the fake by this name, and `scripts/check-dist.sh` looks for it.
Object.assign(window, { nanoEditorFakeBluetooth: bluetooth });
