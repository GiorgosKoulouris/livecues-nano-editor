/**
 * The layer between the codec and the UI: it owns the connection, queues writes,
 * reassembles and dispatches what arrives, reads what the editor needs and keeps
 * the store current.
 *
 * Reads go one at a time, because replies name little of what they answer and a
 * streamed one must not be interleaved with another.
 *
 * Sequences and timings from the AJs Creations protocol notes and traces (MIT, AJs
 * Creations) and DrD85/nano-cortex-editor (MIT, Dominik Schmidt).
 */
import {
  ackPresetChange,
  cabSettingsRequest,
  CodecError,
  deviceInfoRequest,
  firmwareSupport,
  FX_BLOCKS,
  fxModelById,
  fxParamReadRequest,
  initialState,
  keepAlive,
  libraryRequest,
  messageName,
  metadataRequest,
  next,
  presetListRequest,
  readSignal,
  Reassembler,
  stateRequest,
  type FxBlock,
  type NanoCortexState,
  type Signal,
} from '../codec/index.ts';
import { toWrite, type Action } from './actions.ts';
import { FrameLog } from './log.ts';
import { disconnectedState, hasUnsavedChanges, Store } from './store.ts';
import { TransportError, type DeviceTransport, type TransportErrorKind } from './transport.ts';
import { WriteQueue } from './writeQueue.ts';

export const TIMING = {
  keepAlive: 20_000,
  /** Quiet time after the editor's writes before the state is read back. */
  readBack: 300,
  /** The same after the pedal says that something changed. */
  pedalChange: 100,
  /** Quiet time before a read is given up; a streamed reply restarts it. */
  reply: 4000,
  fxReply: 900,
  /** After a given-up parameter read, so that a late reply is not taken for the next. */
  fxHold: 300,
} as const;
const ATTEMPTS = 3;

/** The state reads, widest first: each brings what the later ones do. */
const STATE_READS = ['metadata', 'presetList', 'state'] as const;
type StateRead = (typeof STATE_READS)[number];
type ReadKind = 'deviceInfo' | StateRead | 'fxParams' | 'cabSettings' | 'library';
type ReplyTo = Extract<Signal, { kind: 'reply' }>['to'];

type Outstanding = {
  kind: ReadKind;
  /** `changes` when it was asked for. */
  asked: number;
  /** The session's `editCount` when it was asked for. */
  editCount: number;
  attempt: number;
  block?: FxBlock;
  cab?: string;
  timer?: ReturnType<typeof setTimeout>;
};

const replyTo = (kind: ReadKind): ReplyTo =>
  (STATE_READS as readonly string[]).includes(kind) ? 'state' : (kind as ReplyTo);

/** Names the Cab/IR whose settings are held. */
const cabKey = ({ loadedPreset: p }: NanoCortexState) =>
  p && p.cabIr.slot !== null ? `${p.index}/${p.cabIr.slot}/${p.cabIr.name}` : null;

/** Whether an FX Block is on, has parameters and lacks their values. */
function lacksValues(state: NanoCortexState, block: FxBlock): boolean {
  const fx = state.loadedPreset?.fxBlocks[block];
  return !!fx?.enabled && fx.values === null && !!fxModelById(fx.model)?.params.length;
}

/** Whether `after` newly lacks the values of an FX Block. */
function newlyLacks(before: NanoCortexState, after: NanoCortexState, block: FxBlock) {
  if (!lacksValues(after, block)) return false;
  const [old, now] = [before.loadedPreset, after.loadedPreset!];
  return (
    !lacksValues(before, block) ||
    old?.index !== now.index ||
    old.fxBlocks[block].model !== now.fxBlocks[block].model
  );
}

export class Session {
  readonly store = new Store();
  readonly log: FrameLog;

  private readonly transport: DeviceTransport;
  private readonly queue: WriteQueue;
  private readonly reassembler = new Reassembler();
  private pedal = initialState();
  private outstanding: Outstanding | null = null;
  private readonly wanted = new Set<ReadKind>();
  private readonly wantedFx = new Set<FxBlock>();
  /** Parameter reads given up in a row, by FX Block. */
  private readonly fxFailures = new Map<FxBlock, number>();
  /** Counts what may have switched FX Blocks, and how far a state dump has caught up. */
  private changes = 0;
  private confirmed = 0;
  /** Counts the user's edits, and how far a state dump has caught up. */
  private editCount = 0;
  private reportedEditCount = 0;
  /** Reads wait for this, so that writes and pedal changes can settle. */
  private quiet: ReturnType<typeof setTimeout> | undefined;
  private keepAliveTimer: ReturnType<typeof setInterval> | undefined;
  private notices = 0;
  /** Bumped when a connection ends, so that a late `connect` result is ignored. */
  private generation = 0;

  constructor(transport: DeviceTransport, log = new FrameLog()) {
    this.transport = transport;
    this.log = log;
    this.queue = new WriteQueue({
      write: (frame) => this.write(frame),
      onError: (error) => this.log.event('writeFailed', String(error)),
      onStuck: () => this.lose('unresponsive'),
    });
    transport.onFrame = (packet) => this.receive(packet);
    transport.onDisconnect = () => this.lose('disconnected');
  }

  /** Call from a user gesture. A failure is reported in the store. */
  async connect(): Promise<void> {
    if (this.store.getState().connection !== 'disconnected') return;
    const generation = ++this.generation;
    this.store.set({ ...disconnectedState(), connection: 'connecting' });
    try {
      // Nothing may be awaited before this, or the user gesture is lost.
      await this.transport.connect();
    } catch (error) {
      if (generation !== this.generation) return;
      const kind = error instanceof TransportError ? error.kind : 'failed';
      this.log.event('connectFailed', kind);
      this.store.set({ connection: 'disconnected', error: kind });
      return;
    }
    if (generation !== this.generation) return;
    this.log.event('connected');
    this.store.set({ connection: 'connected' });
    this.keepAliveTimer = setInterval(
      () => this.queue.push({ key: 'keepAlive', barrier: false, frame: keepAlive }),
      TIMING.keepAlive,
    );
    this.wanted.add('deviceInfo').add('metadata').add('library');
    this.pump();
  }

  disconnect(): void {
    this.log.event('disconnect');
    this.end(null);
  }

  /** Sends what the user did. `false` when it cannot be sent now. */
  perform(action: Action): boolean {
    if (this.store.getState().connection !== 'connected') return false;
    const write = toWrite(action, this.pedal);
    if (!write) return false;
    this.log.event('action', action);
    const { frame, key, barrier, unsafe, edits, discards, readBack, rereadFx, rereadCab } = write;
    if (unsafe) this.changes++;
    if (edits) {
      this.editCount++;
      this.store.set({ unreportedEdit: true });
    }
    if (discards) this.forgetEdits();
    // Before the write goes out, so that no read slips in ahead of the quiet time.
    if (readBack) this.readSoon('state', TIMING.readBack);
    rereadFx?.forEach((block) => this.wantedFx.add(block));
    if (rereadCab) this.wanted.add('cabSettings');
    this.queue.push({ key, barrier, frame: () => frame });
    if (action.type === 'selectPreset') this.store.set({ loadingPreset: action.index });
    return true;
  }

  private async write(frame: Uint8Array): Promise<void> {
    const type = messageName(frame.subarray(2));
    this.log.frame('tx', frame, type);
    // The codec notes parameter reads before their reply can arrive.
    this.pedal = next(this.pedal, { sent: frame });
    try {
      await this.transport.write(frame);
    } catch (error) {
      // The pedal can ignore later Preset changes without its acknowledgement: try again.
      if (type !== messageName(ackPresetChange().subarray(2))) throw error;
      this.log.event('writeRetried', type);
      await this.transport.write(frame);
    }
  }

  private receive(packet: Uint8Array): void {
    if (this.store.getState().connection !== 'connected') return;
    const message = this.reassembler.push(packet);
    this.log.frame('rx', packet, message ? messageName(message) : 'part');
    if (!message) {
      if (this.outstanding?.timer !== undefined) this.startTimer(this.outstanding);
      return;
    }
    try {
      this.dispatch(message);
    } catch (error) {
      if (!(error instanceof CodecError)) throw error;
      this.log.event('badMessage', error.message);
    }
  }

  private dispatch(message: Uint8Array): void {
    const signal = readSignal(message);
    const before = this.pedal;
    this.pedal = next(before, { received: message });

    for (const block of FX_BLOCKS) {
      if (newlyLacks(before, this.pedal, block)) this.wantedFx.add(block);
    }
    const cab = cabKey(this.pedal);
    if (cab !== null && cab !== cabKey(before)) this.wanted.add('cabSettings');

    switch (signal.kind) {
      case 'presetChanged':
        this.queue.pushFront({ frame: ackPresetChange });
        // The store still holds the Preset that the pedal has just left.
        if (before.loadedPreset && hasUnsavedChanges(this.store.getState())) {
          this.log.event('unsavedDiscarded', { index: before.loadedPreset.index });
          this.store.set({ notice: { kind: 'unsavedDiscarded', id: ++this.notices } });
        }
        this.forgetEdits();
        this.changes++;
        this.readSoon('state', TIMING.pedalChange);
        break;
      case 'stateChanged':
        this.changes++;
        // No dump carries the cab settings, so they may be what changed.
        this.wanted.add('cabSettings');
        this.readSoon('state', TIMING.pedalChange);
        break;
      case 'presetsChanged':
        if (!signal.ok) this.log.event('rejected', messageName(message));
        this.wanted.add('presetList');
        break;
      case 'slotsChanged':
        if (!signal.ok) this.log.event('rejected', messageName(message));
        this.wanted.add('metadata');
        break;
      case 'reply':
        this.answered(signal);
        break;
    }
    this.publish();
    this.pump();
  }

  private publish(): void {
    const { firmware, serial, presetNames, loadedPreset, cabSettings } = this.pedal;
    const { captureSlots, cabSlots, library, footswitches } = this.pedal;
    this.store.set({
      firmware,
      support: firmware === null ? null : firmwareSupport(firmware),
      serial,
      presetNames,
      loadedPreset,
      cabSettings,
      captureSlots,
      cabSlots,
      library,
      footswitches,
      ...(this.confirmed === this.changes && { loadingPreset: null }),
      ...(this.reportedEditCount === this.editCount && { unreportedEdit: false }),
    });
  }

  private answered(reply: Extract<Signal, { kind: 'reply' }>): void {
    const { to } = reply;
    const read = this.outstanding;
    if (!read || replyTo(read.kind) !== to) return;
    // A dump without the lists asked for is one the pedal sent unasked.
    const listsAsked = read.kind === 'metadata' || read.kind === 'presetList';
    if (reply.to === 'state' && listsAsked && !reply.presets) return;
    clearTimeout(read.timer);
    this.outstanding = null;
    if (to === 'state') {
      this.reportedEditCount = read.editCount;
      if (read.asked === this.changes) this.confirmed = read.asked;
      else this.wanted.add('state');
    }
    if (to === 'fxParams') this.fxFailures.delete(read.block!);
    if (to === 'cabSettings' && read.cab !== cabKey(this.pedal)) {
      // They belong to the Cab/IR that was there when they were asked for.
      this.pedal = { ...this.pedal, cabSettings: null };
      this.wanted.add('cabSettings');
    }
  }

  /** The Unsaved Changes are gone, so no dump is waited for on their account. */
  private forgetEdits(): void {
    this.reportedEditCount = this.editCount;
    this.store.set({ unreportedEdit: false });
  }

  private readSoon(kind: StateRead, delay: number): void {
    this.wanted.add(kind);
    this.holdReads(delay);
  }

  private holdReads(delay: number): void {
    clearTimeout(this.quiet);
    this.quiet = setTimeout(() => {
      this.quiet = undefined;
      this.pump();
    }, delay);
  }

  /** Sends the next wanted read, if none is under way. */
  private pump(): void {
    if (this.outstanding || this.quiet !== undefined) return;
    if (this.store.getState().connection !== 'connected') return;

    if (this.take('deviceInfo')) return this.read('deviceInfo');
    const state = STATE_READS.find((kind) => this.wanted.has(kind));
    if (state) {
      STATE_READS.slice(STATE_READS.indexOf(state)).forEach((kind) => this.wanted.delete(kind));
      return this.read(state);
    }
    const preset = this.pedal.loadedPreset;
    if (preset && this.confirmed === this.changes) {
      for (const block of this.wantedFx) {
        this.wantedFx.delete(block);
        if (preset.fxBlocks[block].enabled && fxModelById(preset.fxBlocks[block].model)) {
          return this.read('fxParams', { block });
        }
      }
    }
    if (preset && this.take('cabSettings') && preset.cabIr.slot !== null) {
      return this.read('cabSettings', { cab: cabKey(this.pedal)! });
    }
    if (this.take('library')) return this.read('library');
  }

  private take(kind: ReadKind): boolean {
    return this.wanted.delete(kind);
  }

  private read(kind: ReadKind, about: Partial<Outstanding> = {}): void {
    const asked = { asked: this.changes, editCount: this.editCount };
    const read: Outstanding = { attempt: 1, ...about, kind, ...asked };
    this.outstanding = read;
    this.queue.push({
      barrier: false,
      frame: () => {
        const frame = this.requestFor(read);
        if (frame) this.startTimer(read);
        else this.abandon(read);
        return frame;
      },
    });
  }

  /** Made when its turn to be written comes. `null`: no longer to be sent. */
  private requestFor({ kind, block }: Outstanding): Uint8Array | null {
    const preset = this.pedal.loadedPreset;
    switch (kind) {
      case 'deviceInfo':
        return deviceInfoRequest(Math.floor(Date.now() / 1000));
      case 'metadata':
        return metadataRequest();
      case 'presetList':
        return presetListRequest();
      case 'state':
        return stateRequest();
      case 'library':
        return libraryRequest();
      case 'cabSettings': {
        const slot = preset?.cabIr.slot;
        if (!preset || slot === null || slot === undefined) return null;
        return cabSettingsRequest(preset.index, slot === 'library' ? 6 : slot);
      }
      case 'fxParams': {
        // Reading an off FX Block has crashed the pedal: check at the last moment.
        const safe = this.confirmed === this.changes && preset?.fxBlocks[block!].enabled;
        return safe ? fxParamReadRequest(block!) : null;
      }
    }
  }

  /** A read that was dropped unsent. An FX read is tried again after the next dump. */
  private abandon(read: Outstanding): void {
    if (this.outstanding !== read) return;
    this.outstanding = null;
    if (read.block) this.wantedFx.add(read.block);
    // Not from within the queue's own turn.
    queueMicrotask(() => this.pump());
  }

  private startTimer(read: Outstanding): void {
    clearTimeout(read.timer);
    const wait = read.kind === 'fxParams' ? TIMING.fxReply : TIMING.reply;
    read.timer = setTimeout(() => this.timedOut(read), wait);
  }

  private timedOut(read: Outstanding): void {
    if (this.outstanding !== read) return;
    this.outstanding = null;
    this.reassembler.reset();
    this.log.event('readTimedOut', { read: read.kind, block: read.block });
    if (read.kind === 'fxParams') {
      this.pedal = next(this.pedal, { readTimedOut: true });
      const failures = (this.fxFailures.get(read.block!) ?? 0) + 1;
      this.fxFailures.set(read.block!, failures);
      if (failures < ATTEMPTS) this.wantedFx.add(read.block!);
      this.holdReads(TIMING.fxHold);
    } else if (read.attempt < ATTEMPTS) {
      this.read(read.kind, { attempt: read.attempt + 1, cab: read.cab });
    } else if (read.kind === 'deviceInfo' || read.kind === 'metadata') {
      // Without these there is nothing to edit.
      this.lose('unresponsive');
    } else {
      this.pump();
    }
  }

  private lose(error: TransportErrorKind): void {
    if (this.store.getState().connection === 'disconnected') return;
    this.log.event('connectionLost', error);
    this.end(error);
  }

  private end(error: TransportErrorKind | null): void {
    this.generation++;
    this.queue.clear();
    this.reassembler.reset();
    clearTimeout(this.outstanding?.timer);
    clearTimeout(this.quiet);
    clearInterval(this.keepAliveTimer);
    this.outstanding = null;
    this.quiet = undefined;
    this.wanted.clear();
    this.wantedFx.clear();
    this.fxFailures.clear();
    this.pedal = initialState();
    this.changes = this.confirmed = 0;
    this.editCount = this.reportedEditCount = 0;
    this.store.set({ ...disconnectedState(), error });
    this.transport.disconnect();
  }
}
