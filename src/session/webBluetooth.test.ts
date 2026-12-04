// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  browserBluetooth,
  NOTIFY_CHARACTERISTIC,
  SERVICES,
  WebBluetoothTransport,
  WRITE_CHARACTERISTIC,
  type BluetoothLike,
  type GattServer,
} from './webBluetooth.ts';

afterEach(() => void vi.useRealTimers());

const named = (name: string) => Object.assign(new Error(name), { name });

class Characteristic extends EventTarget {
  value?: DataView;
  writeValueWithResponse = vi.fn(async () => {});
  startNotifications = vi.fn(async () => {});
}

function fakeBluetooth() {
  const write = new Characteristic();
  const notify = new Characteristic();
  const service = {
    getCharacteristic: vi.fn(async (id: string) => {
      if (id === WRITE_CHARACTERISTIC) return write;
      if (id === NOTIFY_CHARACTERISTIC) return notify;
      throw named('NotFoundError');
    }),
  };
  const server: GattServer & { connected: boolean } = {
    connected: false,
    connect: vi.fn(async () => {
      server.connected = true;
      return server;
    }),
    disconnect: vi.fn(() => void (server.connected = false)),
    getPrimaryService: vi.fn(async () => service),
  };
  const device = Object.assign(new EventTarget(), { gatt: server });
  const requestDevice = vi.fn<BluetoothLike['requestDevice']>(async () => device);
  const transport = new WebBluetoothTransport({ requestDevice });
  return { transport, requestDevice, device, server, service, write, notify };
}

describe('WebBluetoothTransport', () => {
  it('asks for the device in the caller’s gesture, then writes C304 and hears C305', async () => {
    const { transport, requestDevice, write, notify, server } = fakeBluetooth();
    const connecting = transport.connect();
    expect(requestDevice).toHaveBeenCalledWith({
      acceptAllDevices: true,
      optionalServices: SERVICES,
    });
    expect(SERVICES).toEqual([
      '0000a002-0000-1000-8000-00805f9b34fb',
      '0000a003-0000-1000-8000-00805f9b34fb',
    ]);
    expect(transport.state).toBe('connecting');
    await connecting;
    await transport.connect();
    expect(transport.state).toBe('connected');

    await transport.write(Uint8Array.of(1, 2));
    expect(write.writeValueWithResponse).toHaveBeenCalledWith(Uint8Array.of(1, 2));

    const heard = vi.fn();
    transport.onFrame = heard;
    notify.value = new DataView(Uint8Array.of(9, 8, 7).buffer, 1);
    notify.dispatchEvent(new Event('characteristicvaluechanged'));
    expect(heard).toHaveBeenCalledWith(Uint8Array.of(8, 7));
    notify.value = undefined;
    notify.dispatchEvent(new Event('characteristicvaluechanged'));
    expect(heard).toHaveBeenCalledTimes(1);

    transport.disconnect();
    expect(server.disconnect).toHaveBeenCalled();
    expect(transport.state).toBe('disconnected');
    await expect(transport.write(Uint8Array.of(1))).rejects.toMatchObject({
      kind: 'disconnected',
    });
  });

  it('reports a dropped GATT link', async () => {
    const { transport, device, server, write } = fakeBluetooth();
    const lost = vi.fn();
    transport.onDisconnect = lost;
    await transport.connect();
    write.writeValueWithResponse.mockRejectedValue(named('NetworkError'));
    await expect(transport.write(Uint8Array.of(1))).rejects.toMatchObject({ kind: 'failed' });
    server.connected = false;
    await expect(transport.write(Uint8Array.of(1))).rejects.toMatchObject({
      kind: 'disconnected',
    });
    device.dispatchEvent(new Event('gattserverdisconnected'));
    expect(lost).toHaveBeenCalledOnce();
    expect(transport.state).toBe('disconnected');
  });

  it('tells a cancelled chooser from other failures', async () => {
    const { transport, requestDevice } = fakeBluetooth();
    requestDevice.mockRejectedValueOnce(named('NotFoundError'));
    await expect(transport.connect()).rejects.toMatchObject({ kind: 'cancelled' });
    requestDevice.mockRejectedValueOnce(named('SecurityError'));
    await expect(transport.connect()).rejects.toMatchObject({ kind: 'failed' });
    expect(transport.state).toBe('disconnected');
  });

  it('says the pedal is in use when it will not take the link', async () => {
    const { transport, server } = fakeBluetooth();
    vi.mocked(server.connect).mockRejectedValueOnce(named('NetworkError'));
    await expect(transport.connect()).rejects.toMatchObject({ kind: 'inUse' });
  });

  it('tries both services and ends a half set-up link', async () => {
    const { transport, service, server } = fakeBluetooth();
    service.getCharacteristic.mockRejectedValue(named('NotFoundError'));
    await expect(transport.connect()).rejects.toMatchObject({ kind: 'failed' });
    expect(server.getPrimaryService).toHaveBeenCalledTimes(2);
    expect(server.connected).toBe(false);
  });

  it('gives up on a GATT step that hangs', async () => {
    vi.useFakeTimers();
    const { transport, server } = fakeBluetooth();
    vi.mocked(server.getPrimaryService).mockReturnValue(new Promise(() => {}));
    const failed = expect(transport.connect()).rejects.toMatchObject({ kind: 'unresponsive' });
    await vi.advanceTimersByTimeAsync(12_000);
    await failed;
  });

  it('stays disconnected when told so while connecting', async () => {
    const { transport } = fakeBluetooth();
    const connecting = transport.connect();
    transport.disconnect();
    await expect(connecting).rejects.toMatchObject({ kind: 'cancelled' });
    expect(transport.state).toBe('disconnected');
  });

  it('says the link dropped when it does so during set-up', async () => {
    const { transport, device, notify } = fakeBluetooth();
    notify.startNotifications.mockImplementation(async () => {
      device.dispatchEvent(new Event('gattserverdisconnected'));
    });
    await expect(transport.connect()).rejects.toMatchObject({ kind: 'disconnected' });
    expect(transport.state).toBe('disconnected');
  });

  it('needs Web Bluetooth and a GATT server', async () => {
    expect(browserBluetooth()).toBeUndefined();
    await expect(new WebBluetoothTransport().connect()).rejects.toMatchObject({
      kind: 'unsupported',
    });
    const bare = new WebBluetoothTransport({ requestDevice: async () => new EventTarget() });
    await expect(bare.connect()).rejects.toMatchObject({ kind: 'failed' });
  });
});
