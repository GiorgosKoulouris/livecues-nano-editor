/**
 * The Demo Device's memory and what each message does to it, without the transport:
 * messages in the codec's terms go in, replies come out.
 *
 * Behaviour from the AJs Creations protocol notes, traces and test pedal (MIT, AJs
 * Creations) and DrD85/nano-cortex-editor (MIT, Dominik Schmidt).
 */
import { CONTROL, GATE_SWITCH, SELECTOR } from '../codec/commands.ts';
import { uses23Encodings } from '../codec/firmware.ts';
import {
  AMP_KNOBS,
  FOOTSWITCHES,
  FX_BLOCKS,
  fxModelById,
  type Footswitches,
  type FxBlock,
  type Metronome,
} from '../codec/index.ts';
import { fxEnableSlot, paramToTravel, travelToParam } from '../codec/fx.ts';
import { MessageType as T } from '../codec/messageTypes.ts';
import { LIBRARY_POSITION, SLOTS_PER_BANK } from '../codec/state.ts';
import type { DecodedMessage, KnownType, MessageValue } from '../codec/messages.ts';
import {
  cabFilterToTravel,
  cabLevelToTravel,
  cabTravelToFilter,
  cabTravelToLevel,
  captureDbToRaw,
  captureRawToDb,
  clamp,
  gatePercentToRaw,
  gateRawToPercent,
  tempoRange,
} from '../codec/values.ts';
import { copyPreset, DEMO_DATA, factoryDefault, type DemoData, type DemoPreset } from './data.ts';

export type Send = <K extends KnownType>(type: K, value: MessageValue<K>) => void;
export type StageSwitch = 'gate' | FxBlock;

type Value<K extends KnownType> = MessageValue<K>;
const OK = 1;
const REFUSED = 0;
const NAME = { minCharacters: 4, maxBytes: 64 } as const;

export class DemoPedal {
  readonly firmware: string;
  /** Whether a footswitch Preset change still waits for its acknowledgement. */
  awaitingAck = false;
  /** As the last 2.3 tempo frame set it. The pedal never reports it. */
  metronome: Metronome | null = null;
  tuner: { on: boolean; reference: number; muted: boolean };

  private readonly send: Send;
  private readonly data: DemoData;
  private readonly presets: DemoPreset[];
  private readonly captureSlots: string[];
  private readonly cabSlots: DemoData['cabSlots'];
  private footswitches: Footswitches;
  private index = 0;
  /** The Loaded Preset as it sounds now. */
  private live: DemoPreset;
  private dirty = false;
  private globalTempo = 120;
  private tempoGlobal = false;
  private tempoScreen = false;

  constructor(firmware: string, send: Send, data: DemoData = DEMO_DATA) {
    this.firmware = firmware;
    this.send = send;
    this.data = data;
    this.presets = data.presets.map(copyPreset);
    this.captureSlots = [...data.captureSlots];
    this.cabSlots = data.cabSlots.map((cab) => ({ ...cab }));
    this.footswitches = { ...data.footswitches };
    this.live = copyPreset(this.presets[0]!);
    this.tuner = { on: false, reference: data.tuner.reference, muted: false };
  }

  /** Handles one message from the editor. Throws where the real pedal would fail. */
  receive(message: DecodedMessage): void {
    switch (message.type) {
      case T.StateRequest:
        return this.dump(message.value);
      case T.DeviceInfoRequest:
        return this.send(T.DeviceInfoResponse, {
          action: 1,
          status: OK,
          firmware: this.firmware,
          serial: this.data.serial,
        });
      case T.KeepAliveRequest:
        return this.send(T.KeepAliveResponse, {
          action: 3,
          status: OK,
          serial: this.data.serial,
        });
      case T.RetrieveLibraryContentRequest:
        return this.library();
      case T.CabSettingsRequest:
        return this.cabSettings();
      case T.FxParameterReadRequest:
        return this.readFx(message.value);
      case T.SetPresetSlotsRequest:
        return this.setPresetSlots(message.value);
      case T.SetPresetSlotsResponse:
        this.awaitingAck = false;
        return;
      case T.SavePresetRequest:
        return this.save(message.value);
      case T.RenamePresetRequest:
        return this.rename(message.value);
      case T.MovePresetRequest:
        return this.move(message.value);
      case T.DeletePresetRequest:
        return this.delete(message.value);
      case T.Value:
        return this.setValue(message.value);
      case T.Selector:
        return this.select(message.value);
      case T.BypassControl:
        return this.bypass(message.value);
      case T.FxModel:
        return this.fxModel(message.value);
      case T.FxParameter:
        return this.fxParam(message.value);
      case T.CabParameter:
        return this.cabParameter(message.value);
      case T.SetCaptureSlotContentRequest:
        return this.loadCaptureSlot(message.value);
      case T.SetCabinetSlotContentRequest:
        return this.loadCabSlot(message.value);
      case T.TunerMode:
        return this.tunerMode(message.value);
      case T.TempoScreen:
        return this.tempo(message.value);
    }
  }

  /** Nothing is waited for any more, and the Tuner closes. */
  linkLost(): void {
    this.awaitingAck = false;
    this.tuner.on = false;
  }

  // What happens on the pedal itself.

  pressFootswitch(slot: keyof Footswitches): void {
    this.load(this.footswitches[slot]);
    this.awaitingAck = true;
    this.send(T.SetPresetSlotsRequest, {
      event: 1,
      presetIndex: this.index,
      footswitchA1: this.footswitches.a1,
      footswitchB1: this.footswitches.b1,
      footswitchA2: this.footswitches.a2,
      footswitchB2: this.footswitches.b2,
    });
  }

  /** `control` as in type 26: 0–4 the Amp knobs, 10 Capture Volume, 11 gate. */
  turnKnob(control: number, value: number): void {
    this.setValue({ control, value });
    this.send(T.Value, { event: 1, control, value, report: 1 });
  }

  switchStage(stage: StageSwitch, on: boolean): void {
    const slot = stage === 'gate' ? GATE_SWITCH : fxEnableSlot(stage);
    this.bypass({ slot, bypassed: !on });
    this.send(T.BypassControl, { event: 1, slot, bypassed: !on });
  }

  setTuner(on: boolean): void {
    this.tuner.on = on;
    this.send(T.TunerMode, { event: 1, on, reference: this.tuner.reference });
  }

  // Reads.

  private dump({ omitPresets, omitCaptures, omitIrs }: Value<typeof T.StateRequest>): void {
    const { live, firmware } = this;
    const { slot } = live.capture;
    const cab = this.currentCab();
    const [pre1, pre2, post1, post2, post3] = FX_BLOCKS.map((b) => live.fxBlocks[b].model);
    this.send(T.StateResponse, {
      action: 6,
      ...live.amp,
      captureBank: slot === null ? 1 : Math.floor((slot - 1) / SLOTS_PER_BANK) + 1,
      capturePosition: slot === null ? 0 : ((slot - 1) % SLOTS_PER_BANK) + 1,
      cabSlot: live.cabIr.slot ?? 0,
      presetIndex: this.index,
      footswitchA1: this.footswitches.a1,
      footswitchB1: this.footswitches.b1,
      footswitchA2: this.footswitches.a2,
      footswitchB2: this.footswitches.b2,
      firmware,
      fxBypass: Uint8Array.from(FX_BLOCKS, (b) => (live.fxBlocks[b].enabled ? 0 : 1)),
      ...(slot !== null && { capture: { enabled: 1, name: this.captureSlots[slot - 1]! } }),
      ...(cab && { ir: { enabled: 1, shortName: cab.name, fullName: fullName(cab) } }),
      ...(this.dirty && { dirty: true }),
      captureVolume: captureDbToRaw(live.capture.volumeDb),
      tunerReference: this.tuner.reference,
      tunerMuted: this.tuner.muted,
      fxModelPre1: pre1!,
      fxModelPre2: pre2!,
      fxModelPost1: post1!,
      fxModelPost2: post2!,
      fxModelPost3: post3!,
      gateReduction: gatePercentToRaw(live.gate.reduction, firmware) / 255,
      ...(!live.gate.enabled && { gateBypassed: 1 }),
      tempo: this.tempoGlobal ? this.globalTempo : live.tempo,
      ...(this.tempoGlobal && { tempoIsGlobal: true }),
      ...(this.tempoScreen && { tempoScreenActive: true }),
      ...(!omitPresets && { presets: this.presets.map(({ name }) => ({ name })) }),
      ...(!omitCaptures && { captures: this.captureSlots.map((name) => ({ name })) }),
      ...(!omitIrs && {
        irs: this.cabSlots.map((c) => ({ shortName: c.name, fullName: fullName(c) })),
      }),
    });
  }

  private library(): void {
    const { factoryCaptures, userCaptures, factoryCabs, userIrs } = this.data;
    this.send(T.RetrieveLibraryContentResponse, {
      action: 6,
      factoryCaptures: factoryCaptures.map((name) => ({ name })),
      userCaptures: userCaptures.map((name) => ({ name })),
      factoryIrs: [...factoryCabs],
      userIrs: [...userIrs],
    });
  }

  private currentCab() {
    const { slot, mic } = this.live.cabIr;
    const cab = slot === null ? undefined : this.cabSlots[slot - 1];
    return cab && { ...cab, ...mic };
  }

  private cabSettings(): void {
    const cab = this.currentCab();
    const { levelDb, highPassHz, lowPassHz } = this.live.cabIr;
    const index = cab ? this.data.factoryCabs.indexOf(cab.name) : -1;
    this.send(T.CabSettingsResponse, {
      action: 6,
      status: OK,
      // A user Cab/IR has no mic.
      ...(cab &&
        index !== -1 && {
          cab: {
            index,
            name: cab.name,
            position: cab.position - 1,
            mic: cab.mic,
            fullName: cab.name,
          },
          mics: [...this.data.mics],
        }),
      params: {
        level: cabLevelToTravel(levelDb),
        highPass: cabFilterToTravel('highPass', highPassHz),
        lowPass: cabFilterToTravel('lowPass', lowPassHz),
      },
    });
  }

  private readFx({ slot = 0 }: Value<typeof T.FxParameterReadRequest>): void {
    const fx = this.fxAt(slot);
    // It has crashed the real pedal.
    if (!fx.enabled) throw new Error('Parameter read of an FX Block that is off');
    const params = fxModelById(fx.model)!.params;
    const values = params.map((param, i) => paramToTravel(param, fx.values[i]!));
    this.send(T.FxParameterReadResponse, { action: 6, values });
  }

  private fxAt(slot: number) {
    const block = FX_BLOCKS[slot];
    if (!block) throw new Error(`No FX Block ${slot}`);
    return this.live.fxBlocks[block];
  }

  // Presets.

  /** The stored sound becomes the live one; Unsaved Changes are lost. */
  private load(index: number): void {
    this.live = copyPreset(this.presetAt(index));
    this.index = index;
    this.dirty = false;
  }

  private presetAt(index: number): DemoPreset {
    const preset = this.presets[index];
    if (!preset) throw new Error(`No Preset ${index}`);
    return preset;
  }

  private setPresetSlots(value: Value<typeof T.SetPresetSlotsRequest>): void {
    const { presetIndex = 0 } = value;
    if (presetIndex === -1) {
      // A Footswitch Slot assignment: -1 keeps a slot. It discards Unsaved Changes.
      const given = {
        a1: value.footswitchA1,
        b1: value.footswitchB1,
        a2: value.footswitchA2,
        b2: value.footswitchB2,
      };
      for (const key of FOOTSWITCHES) {
        const index = given[key] ?? 0;
        if (index !== -1) this.footswitches[key] = index;
      }
      // Seen on 2.3.0: a Loaded Preset that is on no Footswitch Slot gives way to the
      // one assigned.
      const held = FOOTSWITCHES.some((key) => this.footswitches[key] === this.index);
      const assigned = FOOTSWITCHES.map((key) => given[key] ?? 0).find((index) => index !== -1);
      this.load(held || assigned === undefined ? this.index : assigned);
      this.sendDirty();
      this.send(T.BypassControl, { event: 1 });
    } else {
      this.load(presetIndex);
    }
    this.send(T.SetPresetSlotsResponse, { event: 1, status: OK });
    if (presetIndex !== -1) this.sendDirty();
  }

  /** Why the pedal would not take `name` for the slot, if it would not. */
  private nameProblem(index: number, name: string): string | null {
    if ([...name.trim()].length < NAME.minCharacters) return 'Name too short';
    if (new TextEncoder().encode(name).length > NAME.maxBytes) return 'Name too long';
    const taken = this.presets.some((preset, i) => i !== index && preset.name === name);
    return taken ? 'Name already in use' : null;
  }

  /** A Save, or with another slot's index a Copy. */
  private save({ index = 0, name = '' }: Value<typeof T.SavePresetRequest>): void {
    this.presetAt(index);
    const refused = this.nameProblem(index, name) !== null;
    this.send(T.SavePresetResponse, { action: 6, index, status: refused ? REFUSED : OK });
    if (refused) return;
    this.presets[index] = { ...copyPreset(this.live), name };
    if (index === this.index) this.live.name = name;
    // Reported clean after a Copy too (TRACE §2.5).
    this.dirty = false;
    this.sendDirty();
  }

  private rename({ index = 0, name = '' }: Value<typeof T.RenamePresetRequest>): void {
    const preset = this.presetAt(index);
    const message = this.nameProblem(index, name);
    if (message === null) {
      preset.name = name;
      if (index === this.index) this.live.name = name;
    }
    this.send(T.RenamePresetResponse, {
      action: 6,
      index,
      status: message === null ? OK : REFUSED,
      ...(message !== null && { message }),
    });
  }

  /** The Preset goes to `to` and those in between shift by one. */
  private move({ from = 0, to = 0 }: Value<typeof T.MovePresetRequest>): void {
    this.presetAt(from);
    this.presetAt(to);
    const order = this.presets.map((_, i) => i);
    order.splice(to, 0, ...order.splice(from, 1));
    this.presets.splice(to, 0, ...this.presets.splice(from, 1));
    // What pointed at a Preset follows it.
    this.index = order.indexOf(this.index);
    for (const key of FOOTSWITCHES) this.footswitches[key] = order.indexOf(this.footswitches[key]);
    this.send(T.MovePresetResponse, { action: 6, from, to, status: OK });
    this.sendDirty();
  }

  private delete({ index = 0 }: Value<typeof T.DeletePresetRequest>): void {
    this.presetAt(index);
    this.presets[index] = factoryDefault();
    if (index === this.index) this.load(index);
    this.send(T.BypassControl, { event: 1 });
    this.send(T.DeletePresetResponse, { action: 6, index, status: OK });
  }

  // Live edits.

  private sendDirty(): void {
    this.send(T.PresetDirtyStateChanged, { event: 1, dirty: this.dirty });
  }

  private edited(): void {
    if (this.dirty) return;
    this.dirty = true;
    this.sendDirty();
  }

  private setValue({ control = 0, value = 0 }: Value<typeof T.Value>): void {
    const amp = AMP_KNOBS[control];
    if (amp) this.live.amp[amp] = value;
    else if (control === CONTROL.captureVolume) this.live.capture.volumeDb = captureRawToDb(value);
    else if (control === CONTROL.gate) {
      this.live.gate.reduction = gateRawToPercent(value, this.firmware) ?? 0;
    } else return;
    this.edited();
  }

  private select({ selector = 0, value = 0 }: Value<typeof T.Selector>): void {
    const { capture, cabIr } = this.live;
    const at = (capture.slot ?? 1) - 1;
    const bank = Math.floor(at / SLOTS_PER_BANK);
    if (selector === SELECTOR.captureSlot) capture.slot = value + 1;
    else if (selector === SELECTOR.captureBank) {
      capture.slot = (value - 1) * SLOTS_PER_BANK + (at % SLOTS_PER_BANK) + 1;
    } else if (selector === SELECTOR.capturePosition) {
      capture.slot = value === 0 ? null : bank * SLOTS_PER_BANK + value;
    } else if (selector === SELECTOR.cabSlot) {
      cabIr.slot = value === 0 || value >= LIBRARY_POSITION ? null : value;
      // Selecting a Cab Slot brings back the mic stored in it.
      delete cabIr.mic;
    } else return;
    this.edited();
  }

  private bypass({ slot, bypassed = false }: Value<typeof T.BypassControl>): void {
    const block = FX_BLOCKS.find((b) => fxEnableSlot(b) === slot);
    if (slot === GATE_SWITCH) this.live.gate.enabled = !bypassed;
    else if (block) this.live.fxBlocks[block].enabled = !bypassed;
    else return;
    this.edited();
  }

  /** A new Model starts with every parameter in the middle of its travel. */
  private fxModel({ slot = 0, model = 0 }: Value<typeof T.FxModel>): void {
    const fx = this.fxAt(slot);
    const found = fxModelById(model);
    if (!found?.blocks.includes(FX_BLOCKS[slot]!)) return;
    fx.model = model;
    fx.values = found.params.map((p) => travelToParam(p, p.kind === 'choice' ? 0 : 0.5));
    this.edited();
  }

  private fxParam({ slot = 0, param = 0, value = 0 }: Value<typeof T.FxParameter>): void {
    const fx = this.fxAt(slot);
    const scale = fxModelById(fx.model)?.params[param];
    if (!scale) return;
    fx.values[param] = travelToParam(scale, value);
    this.edited();
  }

  private cabParameter({ level, highPass, lowPass, mic }: Value<typeof T.CabParameter>): void {
    const { cabIr } = this.live;
    if (level !== undefined) cabIr.levelDb = cabTravelToLevel(level);
    if (highPass !== undefined) cabIr.highPassHz = cabTravelToFilter('highPass', highPass);
    if (lowPass !== undefined) cabIr.lowPassHz = cabTravelToFilter('lowPass', lowPass);
    const cab = this.currentCab();
    // The pedal ignores a mic without the cab's index in the factory list.
    if (mic && cab && (mic.index ?? 0) === this.data.factoryCabs.indexOf(cab.name)) {
      cabIr.mic = { mic: mic.mic ?? cab.mic, position: (mic.position ?? 0) + 1 };
    }
    this.edited();
  }

  // Slots. Filling one changes it for every Preset.

  private loadCaptureSlot(value: Value<typeof T.SetCaptureSlotContentRequest>): void {
    const { slot = 0, factory, user } = value;
    const item = factory ?? user;
    const list = factory ? this.data.factoryCaptures : this.data.userCaptures;
    const name = list[item?.index ?? 0];
    const ok = slot < this.captureSlots.length && name !== undefined && name === item?.name;
    if (ok) {
      this.captureSlots[slot] = name;
      // The pedal reports Unsaved Changes for a Capture, not for a Cab/IR.
      this.edited();
    }
    this.send(T.SetCaptureSlotContentResponse, { action: 6, status: ok ? OK : REFUSED });
  }

  private loadCabSlot({ slot = 0, factory, user }: Value<typeof T.SetCabinetSlotContentRequest>) {
    const item = factory ?? user;
    const list = factory ? this.data.factoryCabs : this.data.userIrs;
    const name = list[item?.index ?? 0];
    const cab = this.cabSlots[slot];
    const ok = cab !== undefined && name !== undefined && name === item?.name;
    if (ok) {
      this.cabSlots[slot] = {
        name,
        mic: item.mic ?? this.data.mics.at(-1)!,
        position: (item.position ?? 0) + 1,
      };
      if (this.live.cabIr.slot === slot + 1) delete this.live.cabIr.mic;
    }
    this.send(T.SetCabinetSlotContentResponse, { action: 6, status: ok ? OK : REFUSED });
  }

  // Tuner and Tempo.

  private tunerMode(value: Value<typeof T.TunerMode>): void {
    const { on = false, reference = this.tuner.reference, muted = this.tuner.muted } = value;
    this.tuner = { on, reference, muted };
    this.send(T.TunerMode, value);
  }

  private tempo(value: Value<typeof T.TempoScreen>): void {
    if (uses23Encodings(this.firmware)) this.tempo23(value);
    else this.tempo22(value);
  }

  private echoTempo(): void {
    const tempo = this.tempoGlobal ? this.globalTempo : this.live.tempo;
    this.send(T.TempoScreen, { event: 1, screenActive: true, global: this.tempoGlobal, tempo });
  }

  private setTempo(bpm: number): void {
    const { min, max } = tempoRange(this.firmware);
    const tempo = clamp(bpm, min, max);
    if (this.tempoGlobal) this.globalTempo = tempo;
    else if (tempo !== this.live.tempo) {
      this.live.tempo = tempo;
      // Writing the stored value back clears it (PROTOCOL-NOTES §11).
      const stored = this.presetAt(this.index);
      if (JSON.stringify(this.live) !== JSON.stringify(stored)) return this.edited();
      this.dirty = false;
      this.sendDirty();
    }
  }

  /**
   * Before 2.3: `screenActive` is only heard, which the Demo Device has no way to
   * be, and otherwise the tempo goes into the Preset. Without a tempo it is a query.
   */
  private tempo22({ screenActive, global = false, tempo }: Value<typeof T.TempoScreen>): void {
    this.tempoGlobal = global;
    if (tempo === undefined) return this.echoTempo();
    if (!screenActive) return this.setTempo(tempo);
    this.send(T.TempoScreen, { event: 1, screenActive: true, global, tempo });
  }

  /** From 2.3 the first frame after a close only opens the screen. */
  private tempo23(value: Value<typeof T.TempoScreen>): void {
    if (!value.screenActive) {
      this.tempoScreen = false;
      return;
    }
    // Left-out fields reset the Metronome.
    const { muted = false, volume = 0, timeSignature = 0, note = 0, sound = 0 } = value;
    this.metronome = { muted, volume, timeSignature, note, sound };
    if (!this.tempoScreen) {
      this.tempoScreen = true;
      return this.echoTempo();
    }
    this.tempoGlobal = value.global ?? false;
    if (value.tempo !== undefined) this.setTempo(value.tempo);
  }
}

const fullName = ({ name, mic, position }: DemoData['cabSlots'][number]) =>
  `${name}/${mic}/${position - 1}`;
