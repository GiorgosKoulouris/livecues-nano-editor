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
  type CabSettings,
  type FxBlock,
  type LoadedPreset,
  type Metronome,
  type NanoCortexState,
  type Signal,
  type TunerSettings,
} from '../codec/index.ts';
import {
  toWrite,
  type Action,
  type Prediction,
  type SlotSelection,
  type Write,
} from './actions.ts';
import { lacksValues, StoredSettings, type StoredPart } from './baseline.ts';
import { FrameLog } from './log.ts';
import { loadMetronome } from './metronome.ts';
import type { PresetSettings } from './presetSettings.ts';
import { disconnectedState, Store, type EditorState, type LivePreset } from './store.ts';
import { isTempoAction, TempoControl, type TempoHow } from './tempo.ts';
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

/** The answers a Save, Rename, Move or Delete waits for. */
type Confirmation =
  'SavePresetResponse' | 'RenamePresetResponse' | 'MovePresetResponse' | 'DeletePresetResponse';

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
  /** The Tempo writes made when it was asked for. */
  tempoWrites: number;
  /** The same for `cabEditCount`. */
  cabEditCount: number;
  /** `listChanges` when it was asked for. */
  listChanges: number;
  attempt: number;
  block?: FxBlock;
  /** Of a Preset since replaced: giving it up is not a failure of its FX Block. */
  stale?: boolean;
  cab?: string;
  timer?: ReturnType<typeof setTimeout>;
};

const replyTo = (kind: ReadKind): ReplyTo =>
  (STATE_READS as readonly string[]).includes(kind) ? 'state' : (kind as ReplyTo);

/** Names the Cab/IR whose settings are held. */
const cabKey = ({ loadedPreset: p }: NanoCortexState) =>
  p && p.cabIr.slot !== null ? `${p.index}/${p.cabIr.slot}/${p.cabIr.name}` : null;

/** Whether `after` newly lacks the values of an FX Block. */
function newlyLacks(before: NanoCortexState, after: NanoCortexState, block: FxBlock) {
  const [old, now] = [before.loadedPreset, after.loadedPreset];
  if (!now || !lacksValues(now, block)) return false;
  return (
    !old ||
    !lacksValues(old, block) ||
    old.index !== now.index ||
    old.fxBlocks[block].model !== now.fxBlocks[block].model
  );
}

export class Session {
  readonly store = new Store();
  readonly log: FrameLog;
  /**
   * Runs before a Save or a Delete overwrites the Loaded Preset in slot `index`; if it
   * fails, nothing is written.
   */
  beforeOverwrite: (index: number) => Promise<void> = async () => {};

  private readonly transport: DeviceTransport;
  private readonly queue: WriteQueue;
  private readonly tempo: TempoControl;
  private readonly reassembler = new Reassembler();
  private pedal = initialState();
  private outstanding: Outstanding | null = null;
  private readonly wanted = new Set<ReadKind>();
  private readonly wantedFx = new Set<FxBlock>();
  /** Parameter reads of the Loaded Preset given up in a row, by FX Block. */
  private readonly fxFailures = new Map<FxBlock, number>();
  /** Counts what may have switched FX Blocks, and how far a state dump has caught up. */
  private changes = 0;
  private confirmed = 0;
  /** Counts the user's edits, and how far a state dump has caught up. */
  private editCount = 0;
  private reportedEditCount = 0;
  /** The predictions of the edits not reported on, by write key, the latest last. */
  private readonly predictions = new Map<
    string,
    { predict: Prediction; fx?: FxBlock; edit: number }
  >();
  /** Counts the user's edits of the cab settings, and holds those not read back. */
  private cabEditCount = 0;
  private readonly cabPredictions = new Map<string, NonNullable<Write['predictCab']>>();
  private shownCab: { from: CabSettings; settings: CabSettings } | null = null;
  /**
   * By kind of slot, the slot loads not answered yet, the oldest first (`null`: its slot
   * is no longer to be selected), and the slot to select once all are.
   */
  private readonly awaitedLoads = new Map<
    SlotSelection['type'],
    { slots: (number | null)[]; filled: number | null; timer?: ReturnType<typeof setTimeout> }
  >();
  /** The Loaded Preset last published, and the report it was made from. */
  private shown: { from: LoadedPreset; preset: LivePreset } | null = null;
  /** Reads wait for this, so that writes and pedal changes can settle. */
  private quiet: ReturnType<typeof setTimeout> | undefined;
  private keepAliveTimer: ReturnType<typeof setInterval> | undefined;
  /** The `on` of each Tuner write whose echo is still to come, the oldest first. */
  private tunerEchoes: boolean[] = [];
  private tunerEchoTimer: ReturnType<typeof setTimeout> | undefined;
  /** The editor opened the Tuner, not the pedal. */
  private tunerLive = true;
  private notices = 0;
  private slotLoadFailures = 0;
  private saving: Promise<boolean> | null = null;
  /** A Copy, Move, Swap or Delete is under way. */
  private rearranging = false;
  /** Counts the answers that may have changed the Preset names. */
  private listChanges = 0;
  /** Who waits for a Preset list read that is up to date. */
  private readonly listWaiters = new Set<() => void>();
  /** Who waits for the pedal's answer, called with whether it accepted. */
  private readonly awaited = new Map<Confirmation, (ok: boolean) => void>();
  /** Names sent in a Rename that the Preset list read may not show yet, by slot. */
  private readonly newNames = new Map<number, string>();
  private readonly stored = new StoredSettings((part) =>
    part === 'dump' ? this.readingState : this.coming(part),
  );
  /** Counts how often what was held of the Loaded Preset has been dropped. */
  private loadCount = 0;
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
    this.tempo = new TempoControl({
      pedal: () => ({
        firmware: this.pedal.firmware,
        // Not while another Preset is on its way: the change would land on it.
        tempo:
          this.store.getState().loadingPreset === null
            ? (this.pedal.loadedPreset?.tempo ?? null)
            : null,
        externalClock: this.pedal.tempoScreen.externalClock,
      }),
      write: (frame, { key, live } = {}) =>
        this.queue.push({ key, barrier: !key, edit: live, frame: () => frame }),
      edited: () => this.editCount++,
      readBack: () => this.readSoon('state', TIMING.readBack),
      changed: () => this.store.set(this.live(this.store.getState().loadingPreset)),
    });
    this.store.set({ metronome: this.tempo.metronome });
    transport.onFrame = (packet) => this.receive(packet);
    transport.onDisconnect = () => this.lose('disconnected');
  }

  /** Call from a user gesture. A failure is reported in the store. */
  async connect(): Promise<void> {
    if (this.store.getState().connection !== 'disconnected') return;
    const generation = ++this.generation;
    this.tempo.metronome = loadMetronome();
    const { metronome } = this.tempo;
    this.store.set({ ...disconnectedState(), metronome, connection: 'connecting' });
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
    if (isTempoAction(action)) {
      this.log.event('action', action);
      return this.tempo.perform(action);
    }
    let write = toWrite(action, this.pedal);
    if (!write) return false;
    const loaded = this.pedal.loadedPreset?.index;
    if (action.type === 'deletePreset' && action.index === loaded) {
      write = { ...write, discards: true };
    }
    this.log.event('action', action);
    // Selected later, the slot of a slot load would override this choice.
    if (write.discards) {
      this.dropSelections();
      // Ahead of the write that leaves the Preset.
      this.tempo.abandon();
    }
    if (action.type === 'selectCabSlot') this.dropSelection('selectCabSlot');
    if (action.type === 'selectCaptureSlot' || action.type === 'bypassCapture') {
      this.dropSelection('selectCaptureSlot');
    }
    // A Save stores what is selected, so it cannot wait for the answer.
    if (action.type === 'savePreset') this.selectAwaited();
    if (write.selectAfter) this.awaitSlotLoad(write.selectAfter);
    if (write.discards) this.presetReplaced();
    // A Move may put another Preset in the Loaded Preset's slot.
    if (action.type === 'movePreset' && loaded !== undefined) {
      const { from, to } = action;
      if (loaded >= Math.min(from, to) && loaded <= Math.max(from, to)) this.presetReplaced();
    }
    this.stored.edited(action);
    this.send(action.type, write);
    this.predictTuner(action);
    const { loadingPreset } = this.store.getState();
    const next = action.type === 'selectPreset' ? action.index : loadingPreset;
    this.store.set({ tuner: this.pedal.tuner, ...this.live(next) });
    return true;
  }

  /** Changes the Tempo: of the Loaded Preset, or the global one. */
  setTempo(bpm: number, how: TempoHow): void {
    this.perform({ type: 'setTempo', bpm, how });
  }

  setTempoMode(global: boolean): void {
    this.perform({ type: 'setTempoMode', global });
  }

  setMetronome(change: Partial<Metronome>): void {
    this.perform({ type: 'setMetronome', change });
  }

  /** The Tempo panel closed: what is pending goes out at once. */
  endTempo(): void {
    this.perform({ type: 'endTempo' });
  }

  openTuner(): void {
    this.tunerLive = true;
    this.sendTuner({});
  }

  /** Changes the open Tuner's reference A4 or output mute. */
  setTuner(change: TunerSettings): void {
    if (this.pedal.tuner.on) this.sendTuner(change);
  }

  closeTuner(): void {
    if (this.pedal.tuner.on) this.perform({ type: 'tunerOff' });
  }

  private sendTuner(change: TunerSettings): void {
    const { reference, muted } = { ...this.pedal.tuner, ...change };
    this.perform({ type: 'tunerOn', reference, muted, live: this.tunerLive });
  }

  /** The Tuner is shown as asked at once; its echo is not waited for. */
  private predictTuner(action: Action): void {
    const { tuner } = this.pedal;
    if (action.type === 'tunerOn') {
      const { reference, muted } = action;
      this.pedal = { ...this.pedal, tuner: { ...tuner, on: true, reference, muted } };
    } else if (action.type === 'tunerOff') {
      this.pedal = { ...this.pedal, tuner: { ...tuner, on: false, reading: null } };
    }
  }

  private awaitTunerEcho(on: boolean): void {
    this.tunerEchoes.push(on);
    clearTimeout(this.tunerEchoTimer);
    this.tunerEchoTimer = setTimeout(() => (this.tunerEchoes = []), TIMING.reply);
  }

  private send(name: string, write: Write): void {
    const { frame, key, barrier, unsafe, predict, predictCab } = write;
    const { predictFx, discards, readBack, rereadFx, rereadCab } = write;
    if (unsafe) this.changes++;
    if (predict) {
      this.editCount++;
      const predictionKey = key ?? name;
      // Deleted first, so that it is applied after the edits made since the last one.
      this.predictions.delete(predictionKey);
      this.predictions.set(predictionKey, { predict, fx: predictFx, edit: this.editCount });
      this.shown = null;
    }
    if (predictCab) {
      const predictionKey = key ?? name;
      this.cabEditCount++;
      this.cabPredictions.delete(predictionKey);
      this.cabPredictions.set(predictionKey, predictCab);
      this.shownCab = null;
    }
    if (discards) this.forgetEdits();
    // Before the write goes out, so that no read slips in ahead of the quiet time.
    if (readBack) this.readSoon('state', TIMING.readBack);
    rereadFx?.forEach((block) => this.wantedFx.add(block));
    if (rereadCab) this.wanted.add('cabSettings');
    const edit = !!predict && !write.selectAfter;
    this.queue.push({ key, barrier, edit, frame: () => frame });
  }

  private awaitSlotLoad({ type, slot }: SlotSelection): void {
    const awaited = this.awaitedLoads.get(type) ?? { slots: [], filled: null };
    clearTimeout(awaited.timer);
    awaited.slots.push(slot);
    // An answer that never comes must not hold up the loads after it.
    awaited.timer = setTimeout(() => {
      this.log.event('slotLoadTimedOut', { slot });
      this.slotLoadFailures++;
      this.awaitedLoads.delete(type);
      if (type === 'selectCabSlot') this.wanted.add('cabSettings');
      this.pump();
    }, TIMING.reply);
    this.awaitedLoads.set(type, awaited);
  }

  private slotLoadAnswered(type: SlotSelection['type'], ok: boolean): void {
    // Taken or refused, what the pedal now holds replaces what was predicted.
    if (type === 'selectCabSlot') this.wanted.add('cabSettings');
    const awaited = this.awaitedLoads.get(type);
    if (!awaited) return;
    const slot = awaited.slots.shift() ?? null;
    if (ok && slot !== null) awaited.filled = slot;
    if (awaited.slots.length > 0) return;
    clearTimeout(awaited.timer);
    this.awaitedLoads.delete(type);
    if (awaited.filled !== null) this.select(type, awaited.filled);
  }

  /**
   * What a slot was filled with is heard, and is the Preset's, once the slot is
   * selected (as DrD85 does).
   */
  private select(type: SlotSelection['type'], slot: number): void {
    this.send(type, toWrite({ type, slot }, this.pedal)!);
  }

  /** Selects now what would be selected once the answers are in. */
  private selectAwaited(): void {
    for (const [type, { slots, filled }] of this.awaitedLoads) {
      const slot = slots.findLast((s) => s !== null) ?? filled;
      if (slot === null) continue;
      this.dropSelection(type);
      this.select(type, slot);
    }
  }

  /** The loads are still answered, but their slots are no longer to be selected. */
  private dropSelection(type: SlotSelection['type']): void {
    const awaited = this.awaitedLoads.get(type);
    if (!awaited) return;
    awaited.slots.fill(null);
    awaited.filled = null;
  }

  private dropSelections(): void {
    [...this.awaitedLoads.keys()].forEach((type) => this.dropSelection(type));
  }

  /** Whether a slot load still awaits its answer, after which its slot is selected. */
  get loadingSlot(): boolean {
    return this.awaitedLoads.size > 0;
  }

  /** Whether a live edit has yet to be written. */
  get sendingEdits(): boolean {
    return this.queue.editing;
  }

  /**
   * The Stored Settings of slot `index`, as far as they were read. `null` unless it
   * is the Loaded Preset and was read without Unsaved Changes.
   */
  storedSettings(index: number): PresetSettings | null {
    return this.stored.settings(index);
  }

  /**
   * Whether a read that is on its way or still to be made can add to the Stored
   * Settings. Once `false`, what is missing of them has been given up.
   */
  get readingStored(): boolean {
    return this.stored.reading;
  }

  /** Resolves once `readingStored` is over, or the Preset is replaced. */
  storedSettled(): Promise<void> {
    return this.stored.settled();
  }

  /** The parts of the Stored Settings that have not been read. */
  get missingStored(): StoredPart[] {
    return this.stored.missing;
  }

  /** Changes with every load of a Preset and every lost connection. */
  get loads(): number {
    return this.loadCount;
  }

  private get readingState(): boolean {
    const isState = (kind: ReadKind) => (STATE_READS as readonly ReadKind[]).includes(kind);
    return [...this.wanted, ...(this.outstanding ? [this.outstanding.kind] : [])].some(isState);
  }

  private coming(part: StoredPart): boolean {
    if (part === 'cab') {
      // A slot load is followed by a read of the cab settings.
      if (this.awaitedLoads.has('selectCabSlot') || this.wanted.has('cabSettings')) return true;
      return this.outstanding?.kind === 'cabSettings';
    }
    if (this.outstanding?.block === part) return true;
    // Parameters are read only once a dump has caught up with what may switch blocks.
    return this.wantedFx.has(part) && (this.confirmed === this.changes || this.readingState);
  }

  /** The name slot `index` has, counting a Rename the list does not show yet. */
  presetName(index: number): string {
    const listed = this.newNames.get(index) ?? this.store.getState().presetNames?.[index];
    // An unnamed Preset needs a name the pedal takes (DrD85 does the same).
    return listed || `Preset ${index + 1}`;
  }

  /**
   * Another Preset is on its way or has come, or the same one again: drops what was
   * held of the one before.
   */
  private presetReplaced(): void {
    this.loadCount++;
    this.fxFailures.clear();
    if (this.outstanding) this.outstanding.stale = true;
    this.stored.reset();
  }

  /** Tells the Stored Settings of a dump that is up to date, and reads what they ask. */
  private takeDump(): void {
    const preset = this.pedal.loadedPreset;
    if (!preset) return;
    const { index } = this.stored;
    if (index !== null && index !== preset.index) this.presetReplaced();
    const { cabSettings, captureSlots, cabSlots } = this.pedal;
    const parts = this.stored.dumped(
      { preset, cabSettings, captureSlots, cabSlots },
      { unsaved: preset.unsavedChanges || this.unreported },
    );
    for (const part of parts) {
      if (part === 'cab') this.wanted.add('cabSettings');
      else this.wantedFx.add(part);
    }
  }

  /** How many slot loads the pedal has refused or not answered. */
  get failedSlotLoads(): number {
    return this.slotLoadFailures;
  }

  /**
   * Saves the live state into the Loaded Preset's own slot. `true` once the pedal
   * confirms; a failure is also told as a notice.
   */
  save(): Promise<boolean> {
    this.saving ??= this.saveLoaded().finally(() => (this.saving = null));
    return this.saving;
  }

  /** `true` once the pedal confirms the new name. */
  rename(index: number, name: string): Promise<boolean> {
    if (this.awaited.has('RenamePresetResponse')) return Promise.resolve(false);
    const renamed = this.confirm({ type: 'renamePreset', index, name }, 'RenamePresetResponse');
    this.newNames.set(index, name);
    return renamed.then((ok) => {
      if (!ok) this.newNames.delete(index);
      return ok;
    });
  }

  // The Experimental Actions on the Preset list. Each resolves to whether the pedal
  // took it, once the Preset names have been read again.

  /** A Copy: Saves the live state into another slot as `name`, then loads that slot. */
  copy(target: number, name: string): Promise<boolean> {
    return this.rearrange(async () => {
      const index = this.savableIndex;
      if (index === null || index === target) return false;
      // The pedal is to store the Tempo as it was set.
      const flushing = this.tempo.flush();
      if (flushing) await flushing;
      // The name was chosen for this Preset's sound.
      if (this.savableIndex !== index) return false;
      const action: Action = { type: 'savePreset', index: target, name };
      if (!(await this.confirm(action, 'SavePresetResponse'))) return false;
      this.newNames.set(target, name);
      // A Preset chosen on the pedal meanwhile is not to be overridden.
      if (this.savableIndex === index) this.perform({ type: 'selectPreset', index: target });
      return true;
    });
  }

  /** Moves the Preset in slot `from` to slot `to`. Unsaved Changes are discarded. */
  move(from: number, to: number): Promise<boolean> {
    return this.rearrange(async () => {
      if (from === to || !this.discardChanges()) return false;
      return this.sendMove(from, to);
    });
  }

  /** Exchanges two Presets with two Moves. Unsaved Changes are discarded. */
  swap(a: number, b: number): Promise<boolean> {
    return this.rearrange(async () => {
      if (a === b || !this.discardChanges()) return false;
      if (!(await this.sendMove(a, b))) return false;
      // The first Move shifted `b` one place towards `a`; neighbours are done already.
      const shifted = a < b ? b - 1 : b + 1;
      return shifted === a || this.sendMove(shifted, a);
    });
  }

  /** Deletes a Preset. A Snapshot is taken first if it is the Loaded Preset. */
  delete(index: number): Promise<boolean> {
    return this.rearrange(async () => {
      if (this.savableIndex === null) return false;
      if (this.savableIndex === index) {
        const load = this.loads;
        await this.beforeOverwrite(index);
        // Not what was asked for, if the pedal moved on meanwhile.
        if (load !== this.loads || this.savableIndex !== index) return false;
      }
      this.newNames.delete(index);
      return this.confirm({ type: 'deletePreset', index }, 'DeletePresetResponse');
    });
  }

  private async rearrange(work: () => Promise<boolean>): Promise<boolean> {
    if (this.rearranging || this.saving) return false;
    this.rearranging = true;
    const changesBefore = this.listChanges;
    try {
      const done = await work();
      // Unanswered, the pedal may still have taken it.
      if (!done && this.store.getState().connection === 'connected') {
        this.readSoon('presetList', TIMING.readBack);
        this.listChanges++;
      }
      // After a refusal too: part of it may have happened.
      if (this.listChanges !== changesBefore) await this.listRead();
      return done;
    } catch (error) {
      this.log.event('rearrangeFailed', String(error));
      return false;
    } finally {
      this.rearranging = false;
    }
  }

  /** Loads the Loaded Preset again if it has Unsaved Changes, which gives them up. */
  private discardChanges(): boolean {
    const index = this.savableIndex;
    if (index === null) return false;
    if (!this.store.getState().unsavedChanges) return true;
    return this.perform({ type: 'selectPreset', index });
  }

  private sendMove(from: number, to: number): Promise<boolean> {
    // Held by slot, they would land on other Presets.
    this.newNames.clear();
    return this.confirm({ type: 'movePreset', from, to }, 'MovePresetResponse');
  }

  /** Resolves once the Preset names are up to date, or are not going to be. */
  private listRead(): Promise<void> {
    if (this.store.getState().connection !== 'connected') return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.listWaiters.delete(done);
        resolve();
      };
      const timer = setTimeout(done, TIMING.reply * ATTEMPTS);
      this.listWaiters.add(done);
    });
  }

  /** The Loaded Preset's slot, if a Save can go there now. */
  private get savableIndex(): number | null {
    const { loadedPreset, loadingPreset, presetNames } = this.store.getState();
    return loadingPreset === null && presetNames ? (loadedPreset?.index ?? null) : null;
  }

  private async saveLoaded(): Promise<boolean> {
    const index = this.savableIndex;
    if (index === null) return false;
    const generation = this.generation;
    const load = this.loads;
    let saved = false;
    try {
      await this.beforeOverwrite(index);
      // The pedal is to store the Tempo as it was set.
      const flushing = this.tempo.flush();
      if (flushing) await flushing;
      // The pedal may have changed the Preset meanwhile: its sound must not land here.
      if (load === this.loads && this.savableIndex === index) {
        const name = this.presetName(index);
        const confirmed = this.confirm({ type: 'savePreset', index, name }, 'SavePresetResponse');
        // What is live as the write goes out is what the slot will hold.
        const { loadedPreset, cabSettings, captureSlots, cabSlots } = this.store.getState();
        const live = { preset: loadedPreset!, cabSettings, captureSlots, cabSlots };
        const confirmSaved = this.stored.saving(live);
        saved = await confirmed;
        if (saved) confirmSaved();
      }
    } catch (error) {
      this.log.event('saveFailed', String(error));
    }
    if (!saved && generation === this.generation) {
      this.store.set({ notice: { kind: 'saveFailed', id: ++this.notices } });
    }
    return saved;
  }

  private confirm(action: Action, answer: Confirmation): Promise<boolean> {
    if (this.awaited.has(answer) || !this.perform(action)) return Promise.resolve(false);
    return new Promise((resolve) => {
      const done = (ok: boolean) => {
        clearTimeout(timer);
        this.awaited.delete(answer);
        resolve(ok);
      };
      const timer = setTimeout(() => done(false), TIMING.reply);
      this.awaited.set(answer, done);
    });
  }

  private async write(frame: Uint8Array): Promise<void> {
    const type = messageName(frame.subarray(2));
    this.log.frame('tx', frame, type);
    // The codec notes parameter reads before their reply can arrive.
    this.pedal = next(this.pedal, { sent: frame });
    const written = readSignal(frame.subarray(2));
    if (written.kind === 'tuner') this.awaitTunerEcho(written.on);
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
    // An echo may be older than what was asked since: it must not undo that.
    // One that says otherwise than the echo awaited is the pedal's own switching.
    if (signal.kind === 'tuner' && signal.on === this.tunerEchoes[0]) {
      this.tunerEchoes.shift();
      return;
    }
    const before = this.pedal;
    this.pedal = next(before, { received: message });

    for (const block of FX_BLOCKS) {
      if (newlyLacks(before, this.pedal, block)) this.wantedFx.add(block);
    }
    // Not every change of Preset need come with a notice.
    if (before.loadedPreset && before.loadedPreset.index !== this.pedal.loadedPreset?.index) {
      this.fxFailures.clear();
    }
    // A slot chosen on the pedal is not to be undone.
    if (before.loadedPreset?.cabIr.slot !== this.pedal.loadedPreset?.cabIr.slot) {
      this.dropSelection('selectCabSlot');
    }
    if (before.loadedPreset?.capture.slot !== this.pedal.loadedPreset?.capture.slot) {
      this.dropSelection('selectCaptureSlot');
    }
    const cab = cabKey(this.pedal);
    if (cab !== null && cab !== cabKey(before)) this.wanted.add('cabSettings');

    switch (signal.kind) {
      case 'tuner':
        // Switched on at the pedal: answered as DrD85 does, so that readings come.
        if (!before.tuner.on && this.pedal.tuner.on) {
          this.tunerLive = false;
          this.sendTuner({});
        }
        break;
      case 'tempo':
        this.tempo.answered();
        break;
      case 'presetChanged':
        this.queue.pushFront({ frame: ackPresetChange });
        // Not the store's flag, which is down while the user's own choice loads.
        if (
          before.loadedPreset &&
          (before.loadedPreset.unsavedChanges || this.unreported || this.tempo.unsent)
        ) {
          this.log.event('unsavedDiscarded', { index: before.loadedPreset.index });
          this.store.set({ notice: { kind: 'unsavedDiscarded', id: ++this.notices } });
        }
        // Those still waiting would land on the Preset that came.
        this.queue.dropEdits();
        this.tempo.abandon();
        this.forgetEdits();
        this.presetReplaced();
        this.dropSelections();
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
        this.listChanges++;
        if (!signal.ok) this.log.event('rejected', messageName(message));
        this.wanted.add('presetList');
        this.awaited.get(messageName(message) as Confirmation)?.(signal.ok);
        break;
      case 'slotsChanged':
        if (!signal.ok) {
          this.slotLoadFailures++;
          this.log.event('rejected', messageName(message));
          this.store.set({ notice: { kind: 'loadFailed', id: ++this.notices } });
        }
        this.wanted.add('metadata');
        this.slotLoadAnswered(
          messageName(message) === 'SetCabinetSlotContentResponse'
            ? 'selectCabSlot'
            : 'selectCaptureSlot',
          signal.ok,
        );
        break;
      case 'reply':
        this.answered(signal);
        break;
    }
    this.publish();
    this.pump();
  }

  private publish(): void {
    const { firmware, serial, presetNames } = this.pedal;
    const { captureSlots, cabSlots, library, footswitches } = this.pedal;
    this.store.set({
      firmware,
      support: firmware === null ? null : firmwareSupport(firmware),
      serial,
      presetNames,
      captureSlots,
      cabSlots,
      library,
      footswitches,
      tuner: this.pedal.tuner,
      ...this.live(this.confirmed === this.changes ? null : this.store.getState().loadingPreset),
    });
  }

  /** Whether there is an edit the pedal has not reported on. */
  private get unreported(): boolean {
    return this.editCount !== this.reportedEditCount;
  }

  /** What the store says of the Loaded Preset while `loadingPreset` is on its way. */
  private live(
    loadingPreset: number | null,
  ): Pick<
    EditorState,
    'loadedPreset' | 'cabSettings' | 'unsavedChanges' | 'loadingPreset' | 'tempo' | 'metronome'
  > {
    const reported = this.pedal.loadedPreset;
    const { metronome } = this.tempo;
    if (!reported) {
      const none = { loadedPreset: null, cabSettings: null, tempo: null, metronome };
      return { ...none, unsavedChanges: false, loadingPreset };
    }
    // The same object while nothing changes, so that the store's listeners rest.
    if (this.shown?.from !== reported) {
      const settings: LivePreset & { unsavedChanges?: boolean } = { ...reported };
      delete settings.unsavedChanges;
      const preset = [...this.predictions.values()].reduce<LivePreset>(
        (shown, { predict }) => predict(shown),
        settings,
      );
      this.shown = { from: reported, preset };
    }
    return {
      loadedPreset: this.shown.preset,
      // Those of another Cab Slot than the one chosen must not be shown, or written back.
      cabSettings:
        this.shown.preset.cabIr.slot === reported.cabIr.slot ? this.liveCabSettings() : null,
      unsavedChanges:
        loadingPreset === null && (reported.unsavedChanges || this.unreported || this.tempo.unsent),
      loadingPreset,
      tempo: this.liveTempo(reported),
      metronome,
    };
  }

  private liveTempo({ tempo }: LoadedPreset): EditorState['tempo'] {
    const { bpm, global } = this.tempo.shown ?? tempo;
    const { externalClock } = this.pedal.tempoScreen;
    const held = this.store.getState().tempo;
    // The same object while nothing changes, so that the store's listeners rest.
    const same =
      held?.bpm === bpm && held.global === global && held.externalClock === externalClock;
    return same ? held : { bpm, global, externalClock };
  }

  private liveCabSettings(): CabSettings | null {
    const reported = this.pedal.cabSettings;
    if (!reported) return null;
    if (this.shownCab?.from !== reported) {
      const settings = [...this.cabPredictions.values()].reduce(
        (shown, predict) => predict(shown),
        reported,
      );
      this.shownCab = { from: reported, settings };
    }
    return this.shownCab.settings;
  }

  private dropCabPredictions(): void {
    this.cabPredictions.clear();
    this.shownCab = null;
  }

  /** Drops the predictions of what `reported` says the pedal has now told of. */
  private dropPredictions(
    isReported: (prediction: { fx?: FxBlock; edit: number }) => boolean = () => true,
  ): void {
    for (const [key, prediction] of this.predictions) {
      if (!isReported(prediction)) continue;
      this.predictions.delete(key);
      this.shown = null;
    }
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
      this.tempo.dumped(read.tempoWrites, this.pedal.tempoScreen.open);
      this.reportedEditCount = read.editCount;
      // An FX Block's values wait for their own read.
      if (read.editCount === this.editCount) this.dropPredictions(({ fx }) => !fx);
      if (read.asked === this.changes) {
        this.confirmed = read.asked;
        this.takeDump();
      } else this.wanted.add('state');
    }
    // A list that comes after the answer to a Rename shows its name.
    if (reply.to === 'state' && reply.presets && !this.awaited.has('RenamePresetResponse')) {
      this.newNames.clear();
    }
    if (reply.to === 'state' && reply.presets && read.listChanges === this.listChanges) {
      // After this dump is published.
      queueMicrotask(() => this.listWaiters.forEach((done) => done()));
    }
    if (to === 'fxParams') {
      this.fxFailures.delete(read.block!);
      this.stored.readFx(read.block!, this.pedal.loadedPreset);
      // Those made since the read was asked for are not in it.
      this.dropPredictions(({ fx, edit }) => fx === read.block && edit <= read.editCount);
    }
    if (to === 'cabSettings' && read.cabEditCount === this.cabEditCount) this.dropCabPredictions();
    if (to === 'cabSettings' && read.cab !== cabKey(this.pedal)) {
      // They belong to the Cab/IR that was there when they were asked for.
      this.pedal = { ...this.pedal, cabSettings: null };
      this.wanted.add('cabSettings');
    } else if (to === 'cabSettings') {
      const { cabSettings, loadedPreset } = this.pedal;
      if (cabSettings && loadedPreset) this.stored.readCab(cabSettings, loadedPreset);
    }
  }

  /** The Unsaved Changes are gone, so no dump is waited for on their account. */
  private forgetEdits(): void {
    this.reportedEditCount = this.editCount;
    this.dropPredictions();
    this.dropCabPredictions();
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
    // Whatever led here may have ended the last read of a part.
    this.stored.changed();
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
        // Switched off before its read.
        this.stored.giveUp(block);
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
    const { changes, editCount, cabEditCount, listChanges } = this;
    const tempoWrites = this.tempo.writes;
    const asked = { asked: changes, editCount, cabEditCount, listChanges, tempoWrites };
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
      const failures = (this.fxFailures.get(read.block!) ?? 0) + (read.stale ? 0 : 1);
      this.fxFailures.set(read.block!, failures);
      if (failures < ATTEMPTS) this.wantedFx.add(read.block!);
      else this.stored.giveUp(read.block!);
      this.holdReads(TIMING.fxHold);
    } else if (read.attempt < ATTEMPTS) {
      this.read(read.kind, { attempt: read.attempt + 1, cab: read.cab });
    } else if (read.kind === 'deviceInfo' || read.kind === 'metadata') {
      // Without these there is nothing to edit.
      this.lose('unresponsive');
    } else {
      // Not on account of a read that was for the Preset before.
      if (read.kind === 'cabSettings' && read.cab === cabKey(this.pedal)) this.stored.giveUp('cab');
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
    clearTimeout(this.tunerEchoTimer);
    this.tunerEchoes = [];
    this.tempo.reset();
    this.outstanding = null;
    this.quiet = undefined;
    this.wanted.clear();
    this.wantedFx.clear();
    this.pedal = initialState();
    this.changes = this.confirmed = 0;
    this.editCount = this.reportedEditCount = 0;
    this.predictions.clear();
    this.shown = null;
    this.cabEditCount = 0;
    this.dropCabPredictions();
    this.awaitedLoads.forEach(({ timer }) => clearTimeout(timer));
    this.awaitedLoads.clear();
    this.awaited.forEach((done) => done(false));
    this.newNames.clear();
    this.listWaiters.forEach((done) => done());
    this.presetReplaced();
    this.store.set({ ...disconnectedState(), metronome: this.tempo.metronome, error });
    this.transport.disconnect();
  }
}
