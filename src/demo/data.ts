/**
 * What the Demo Device holds when it starts. Edit freely: Presets are written in the
 * editor's own units, and FX Models and their parameters go by name.
 *
 * The factory Capture and cab names are those a factory Library lists in the
 * recordings of AJs-Creations/nano-cortex-editor-mac (MIT, AJs Creations), without
 * the two Captures named after a person; the mic names are from the same project.
 * The Presets are made up.
 */
import {
  FX_BLOCKS,
  FX_MODELS,
  knobScaleFor,
  type AmpKnob,
  type Footswitches,
  type FxBlock,
} from '../codec/index.ts';

export type DemoPreset = {
  /** Empty in the factory default Preset. */
  name: string;
  /** `reduction` in percent. */
  gate: { enabled: boolean; reduction: number };
  /** `slot` is a Capture Slot, 1–25; `null` bypasses. */
  capture: { slot: number | null; volumeDb: number };
  /** Raw, 0–255. */
  amp: Record<AmpKnob, number>;
  /** `slot` is a Cab Slot, 1–5; `null` bypasses. */
  cabIr: {
    slot: number | null;
    levelDb: number;
    highPassHz: number;
    lowPassHz: number;
    /** Heard in place of the slot's own, until a Cab Slot is selected. */
    mic?: Pick<DemoCab, 'mic' | 'position'>;
  };
  /** `values` are in wire order and display units, the option index of a choice. */
  fxBlocks: Record<FxBlock, { model: number; enabled: boolean; values: number[] }>;
  tempo: number;
};

/** A Cab/IR in a Cab Slot; `position` is 1–6. */
export type DemoCab = { name: string; mic: string; position: number };

const FACTORY_CAPTURES: readonly string[] = [
  'Comet 60 5',
  'Bogna X100B Ch1 1',
  'Watt Custom Clean 7',
  'US HRDLX ChA 6',
  'Comet 60 6',
  'NoMatch Chief 1',
  'US Prince 65 4',
  'Watt Custom VH 1',
  'D-Cell H4 Ch2 1',
  'Bogna Fish+290 5',
  'Brit 2555 Rhy 12',
  'Custom 3SE+290 2',
  'D-Cell H4 Ch3 3',
  'ENG Energy 3',
  'Bogna X100B Ch3 Lead 18',
  'CA Studio+290 2',
  'PV 505Sig 7',
  'Brit 2555 Lead 1',
  'Aggi 751 31',
  'Amped SV Classic 3',
  'Rodent+SV 3',
  'CA MixBass 3 Amp2',
  'Anima Fuzz 8',
];

const FACTORY_CABS: readonly string[] = [
  '110 US PRN C10R',
  '112 UK C15 Blue',
  '115 Amped Modern',
  '212 Match D30 Sig A',
  '212 US TWN C12Q 00s',
  "412 Brit TV GB75Hz '69",
  "412 CA Stand OS A V30 '01",
  '412 CA Trad S UKV30 90s',
  "412 Zila Cust V30 '12 V2",
  '810 Amped VT Aln 70s',
];

const MICS: readonly string[] = [
  'Condenser 184',
  'Condenser 414',
  'Dynamic 421',
  'Dynamic 57',
  'Ribbon 160',
];

/** Each parameter at its middle, each choice at its first option; `set` overrides. */
function fx(name: string, enabled: boolean, set: Record<string, number | string> = {}) {
  const model = FX_MODELS.find((m) => m.name === name);
  if (!model) throw new Error(`No FX Model ${name}`);
  const unknown = Object.keys(set).filter((key) => !model.params.some((p) => p.name === key));
  if (unknown.length > 0) throw new Error(`${name} has no ${unknown.join(', ')}`);
  const values = model.params.map((param) => {
    const value = set[param.name];
    if (typeof value === 'string') {
      const option = param.kind === 'choice' ? param.options.indexOf(value) : -1;
      if (option === -1) throw new Error(`${name}: ${param.name} has no option ${value}`);
      return option;
    }
    if (value !== undefined) return value;
    if (param.kind === 'choice') return 0;
    const { min, max, step } = knobScaleFor(param);
    return Number((min + Math.round((max - min) / 2 / step) * step).toFixed(param.decimals));
  });
  return { model: model.id, enabled, values };
}

export function factoryDefault(): DemoPreset {
  return {
    name: '',
    gate: { enabled: false, reduction: 30 },
    capture: { slot: null, volumeDb: 0 },
    amp: { gain: 127, level: 127, bass: 127, mid: 127, treble: 127 },
    cabIr: { slot: null, levelDb: 0, highPassHz: 20, lowPassHz: 20000 },
    fxBlocks: {
      pre1: fx('Green 808', false),
      pre2: fx('Green 808', false),
      post1: fx('Chief CE2W (ST)', false),
      post2: fx('Analog Delay', false),
      post3: fx('Mind Hall', false),
    },
    tempo: 120,
  };
}

type Sound = {
  gate?: number;
  capture: string;
  volumeDb?: number;
  /** Gain, bass, mid, treble, level: 0–10 as the pedal shows them. */
  amp: [number, number, number, number, number];
  cab: number;
  highPassHz?: number;
  lowPassHz?: number;
  fx?: Partial<DemoPreset['fxBlocks']>;
  tempo?: number;
};

const raw = (knob: number) => Math.round((knob / 10) * 255);

function preset(name: string, sound: Sound): DemoPreset {
  const base = factoryDefault();
  const [gain, bass, mid, treble, level] = sound.amp.map(raw) as Sound['amp'];
  const slot = FACTORY_CAPTURES.indexOf(sound.capture) + 1;
  if (slot === 0) throw new Error(`No factory Capture ${sound.capture}`);
  return {
    name,
    gate: { enabled: sound.gate !== undefined, reduction: sound.gate ?? base.gate.reduction },
    capture: { slot, volumeDb: sound.volumeDb ?? 0 },
    amp: { gain, bass, mid, treble, level },
    cabIr: {
      slot: sound.cab,
      levelDb: 0,
      highPassHz: sound.highPassHz ?? base.cabIr.highPassHz,
      lowPassHz: sound.lowPassHz ?? base.cabIr.lowPassHz,
    },
    fxBlocks: { ...base.fxBlocks, ...sound.fx },
    tempo: sound.tempo ?? base.tempo,
  };
}

const EXAMPLES: readonly DemoPreset[] = [
  preset('Glass Clean', {
    capture: 'US Prince 65 4',
    amp: [3.5, 5, 4.5, 6, 6],
    cab: 2,
    fx: {
      pre1: fx('Opto Comp (M)', true),
      post1: fx('Chief CE2W (ST)', false),
      post3: fx('Mind Hall', true),
    },
    tempo: 96,
  }),
  preset('Edge of Breakup', {
    capture: 'Watt Custom Clean 7',
    amp: [5, 5, 5.5, 5.5, 5.5],
    cab: 2,
    fx: {
      pre2: fx('Green 808', true, { Overdrive: 3, Tone: 5.5, Level: 6 }),
      post2: fx('Analog Delay', true),
      post3: fx('Mind Hall', true),
    },
    tempo: 104,
  }),
  preset('Brit Crunch', {
    gate: 25,
    capture: 'Brit 2555 Rhy 12',
    amp: [5.5, 5, 6, 5.5, 5],
    cab: 3,
    highPassHz: 80,
    lowPassHz: 9000,
    fx: { pre2: fx('Green 808', false), post3: fx('Mind Hall', true) },
  }),
  preset('Singing Lead', {
    gate: 35,
    capture: 'Brit 2555 Lead 1',
    amp: [6.5, 4.5, 6.5, 5.5, 5],
    cab: 4,
    highPassHz: 100,
    fx: {
      pre2: fx('Green 808', true, { Overdrive: 4, Tone: 6, Level: 7 }),
      post2: fx('Analog Delay', true),
      post3: fx('Mind Hall', true),
    },
    tempo: 92,
  }),
  preset('Tight Rhythm', {
    gate: 55,
    capture: 'PV 505Sig 7',
    amp: [6, 5.5, 4, 6, 5],
    cab: 4,
    highPassHz: 90,
    lowPassHz: 10000,
    fx: { pre2: fx('Green 808', true, { Overdrive: 1.5, Tone: 6, Level: 8 }) },
    tempo: 140,
  }),
  preset('Wide Ambient', {
    capture: 'Watt Custom VH 1',
    volumeDb: -3,
    amp: [3, 5, 5, 5.5, 5.5],
    cab: 2,
    fx: {
      post1: fx('Chief CE2W (ST)', true),
      post2: fx('Digital Delay (ST)', true),
      post3: fx('Mind Hall', true),
    },
    tempo: 76,
  }),
  preset('Tweed Blues', {
    capture: 'US HRDLX ChA 6',
    amp: [6, 5.5, 5.5, 5, 5.5],
    cab: 1,
    fx: { post2: fx('Analog Delay', false), post3: fx('Mind Hall', true) },
    tempo: 88,
  }),
  preset('Funk Snap', {
    capture: 'NoMatch Chief 1',
    amp: [3, 4.5, 5, 6.5, 6],
    cab: 2,
    fx: { pre1: fx('VCA Comp (M)', true), pre2: fx('Envelope Filter', true) },
    tempo: 108,
  }),
  preset('Fuzz Wall', {
    gate: 45,
    capture: 'D-Cell H4 Ch3 3',
    volumeDb: -2,
    amp: [5, 6, 5, 4.5, 4.5],
    cab: 3,
    fx: { pre1: fx('Facial Fuzz', true), post3: fx('Mind Hall', true) },
  }),
  preset('Octave Riff', {
    gate: 30,
    capture: 'ENG Energy 3',
    amp: [5.5, 6, 5, 5, 5],
    cab: 4,
    fx: { pre1: fx('Poly Octaver', true) },
    tempo: 118,
  }),
  preset('Round Bass', {
    capture: 'Amped SV Classic 3',
    amp: [4.5, 6, 5, 4.5, 5.5],
    cab: 5,
    lowPassHz: 7000,
    fx: { pre1: fx('Opto Comp (M)', true) },
  }),
  preset('Grit Bass', {
    gate: 20,
    capture: 'Rodent+SV 3',
    amp: [5.5, 5.5, 6, 5, 5],
    cab: 5,
    fx: { pre1: fx('Solid State Comp (M)', true), pre2: fx('Microtubes B3K', false) },
  }),
];

export const DEMO_DATA = {
  serial: 'DEMO-DEVICE',
  presets: Array.from({ length: 64 }, (_, i) => EXAMPLES[i] ?? factoryDefault()),
  /** Slot by slot; the 23 factory Captures, and two of them again. */
  captureSlots: [...FACTORY_CAPTURES, 'US Prince 65 4', 'Brit 2555 Rhy 12'],
  cabSlots: [
    { name: '110 US PRN C10R', mic: 'Ribbon 160', position: 3 },
    { name: '212 US TWN C12Q 00s', mic: 'Dynamic 57', position: 3 },
    { name: "412 Brit TV GB75Hz '69", mic: 'Dynamic 57', position: 4 },
    { name: "412 CA Stand OS A V30 '01", mic: 'Dynamic 57', position: 3 },
    { name: '810 Amped VT Aln 70s', mic: 'Ribbon 160', position: 3 },
  ] satisfies DemoCab[],
  factoryCaptures: FACTORY_CAPTURES,
  factoryCabs: FACTORY_CABS,
  userCaptures: [] as readonly string[],
  userIrs: [] as readonly string[],
  mics: MICS,
  /** 0-based Preset indices. */
  footswitches: { a1: 0, b1: 1, a2: 2, b2: 3 } satisfies Footswitches,
  tuner: { reference: 440 },
};

export type DemoData = typeof DEMO_DATA;

/** For the Demo Device: a copy it may change. */
export const copyPreset = (from: DemoPreset): DemoPreset => ({
  ...from,
  gate: { ...from.gate },
  capture: { ...from.capture },
  amp: { ...from.amp },
  cabIr: { ...from.cabIr },
  fxBlocks: Object.fromEntries(
    FX_BLOCKS.map((b) => [b, { ...from.fxBlocks[b], values: [...from.fxBlocks[b].values] }]),
  ) as DemoPreset['fxBlocks'],
});
