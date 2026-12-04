/**
 * What a session talks to: the Web Bluetooth transport here, the Demo Device
 * later. Both carry the same frames.
 */
export type TransportState = 'disconnected' | 'connecting' | 'connected';

/**
 * Why a connection failed or ended. `inUse`: something else, usually Cortex Cloud,
 * holds the pedal. `disconnected`: the GATT link dropped. `unresponsive`: the pedal
 * stopped answering. Each has a text under `connection.error.*` in the strings.
 */
export type TransportErrorKind =
  'cancelled' | 'inUse' | 'disconnected' | 'unsupported' | 'unresponsive' | 'failed';

export class TransportError extends Error {
  override name = 'TransportError';
  readonly kind: TransportErrorKind;

  constructor(kind: TransportErrorKind, cause?: unknown) {
    super(kind, { cause });
    this.kind = kind;
  }
}

export interface DeviceTransport {
  readonly state: TransportState;
  /** Rejects with a `TransportError`. */
  connect(): Promise<void>;
  disconnect(): void;
  /** One packet to the pedal. Rejects with a `TransportError`. */
  write(frame: Uint8Array): Promise<void>;
  /** Each packet from the pedal; a long message spans several. */
  onFrame: ((packet: Uint8Array) => void) | null;
  /** The link ended without `disconnect` being called. */
  onDisconnect: (() => void) | null;
}
