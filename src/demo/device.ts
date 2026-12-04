/**
 * The Demo Device (spec §10): a simulated Nano Cortex behind `DeviceTransport`. It
 * takes and sends the real frames, through the codec. Its state lasts as long as
 * the object, so a reload of the page resets it.
 */
import { messageFromBytes, Reassembler, splitMessage } from '../codec/frame.ts';
import type { Footswitches } from '../codec/index.ts';
import { decodeMessage, encodeMessage } from '../codec/messages.ts';
import { MessageType as T } from '../codec/messageTypes.ts';
import { TransportError, type DeviceTransport, type TransportState } from '../session/transport.ts';
import type { DemoData } from './data.ts';
import { DemoPedal, type Send, type StageSwitch } from './pedal.ts';

export type DemoOptions = { firmware?: string; data?: DemoData };

export const DEMO_TIMING = {
  /** How long a message from the Demo Device takes. */
  reply: 10,
  /** Between tuner readings. */
  tuner: 100,
} as const;

export class DemoDevice implements DeviceTransport {
  onFrame: DeviceTransport['onFrame'] = null;
  onDisconnect: DeviceTransport['onDisconnect'] = null;
  state: TransportState = 'disconnected';

  private readonly pedal: DemoPedal;
  private readonly reassembler = new Reassembler();
  private readonly pending = new Set<ReturnType<typeof setTimeout>>();
  private tunerTimer: ReturnType<typeof setInterval> | undefined;
  private readings = 0;

  constructor({ firmware = '2.3.0', data }: DemoOptions = {}) {
    this.pedal = new DemoPedal(firmware, (type, value) => this.send(type, value), data);
  }

  async connect(): Promise<void> {
    this.state = 'connected';
  }

  disconnect(): void {
    this.state = 'disconnected';
    this.reassembler.reset();
    this.pending.forEach(clearTimeout);
    this.pending.clear();
    clearInterval(this.tunerTimer);
    this.tunerTimer = undefined;
    this.pedal.linkLost();
  }

  async write(frame: Uint8Array): Promise<void> {
    if (this.state !== 'connected') throw new TransportError('disconnected');
    const bytes = this.reassembler.push(frame);
    if (!bytes) return;
    try {
      const message = decodeMessage(messageFromBytes(bytes));
      if (message) this.pedal.receive(message);
    } catch (error) {
      throw new TransportError('failed', error);
    }
    this.runTuner();
  }

  // What happens on the pedal itself, for tests of the editor following it.

  get awaitingAck(): boolean {
    return this.pedal.awaitingAck;
  }
  pressFootswitch(slot: keyof Footswitches): void {
    this.pedal.pressFootswitch(slot);
  }
  /** `control` as in type 26: 0–4 the Amp knobs, 10 Capture Volume, 11 gate. */
  turnKnob(control: number, raw: number): void {
    this.pedal.turnKnob(control, raw);
  }
  switchStage(stage: StageSwitch, on: boolean): void {
    this.pedal.switchStage(stage, on);
  }
  setTuner(on: boolean): void {
    this.pedal.setTuner(on);
    this.runTuner();
  }
  /** The link drops. */
  drop(): void {
    this.disconnect();
    this.onDisconnect?.();
  }

  private readonly send: Send = (type, value) => {
    if (this.state !== 'connected') return;
    const packets = splitMessage(encodeMessage(type, value));
    // One timer each, all of the same length, so they arrive in order.
    const timer = setTimeout(() => {
      this.pending.delete(timer);
      packets.forEach((packet) => this.onFrame?.(packet));
    }, DEMO_TIMING.reply);
    this.pending.add(timer);
  };

  private runTuner(): void {
    if (!this.pedal.tuner.on) {
      clearInterval(this.tunerTimer);
      this.tunerTimer = undefined;
      return;
    }
    this.tunerTimer ??= setInterval(() => {
      // A string drifting slowly around its note.
      const cents = 18 * Math.sin(this.readings++ / 15);
      this.send(T.TunerMetering, {
        event: 1,
        note: 'E',
        cents,
        valid: true,
        centered: Math.abs(cents) <= 2,
      });
    }, DEMO_TIMING.tuner);
  }
}
