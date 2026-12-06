/**
 * FX Blocks and FX Models: the catalogue's shape, lookups and value curves.
 *
 * Ported from DrD85/nano-cortex-editor (MIT, Dominik Schmidt) and the AJs Creations
 * editors and protocol notes (MIT, AJs Creations).
 */
import { positionToValue, snap, valueToPosition, type KnobScale } from '../ui/knobValue.ts';
import { FX_MODELS } from './fxModels.ts';

export { FX_MODELS };

export const FX_BLOCKS = ['pre1', 'pre2', 'post1', 'post2', 'post3'] as const;
export type FxBlock = (typeof FX_BLOCKS)[number];

/** Category names as DrD85 v1.19 lists them. */
export type FxCategory =
  | 'Overdrive'
  | 'Utility'
  | 'Wah/Filter'
  | 'Compressor'
  | 'Pitch'
  | 'Utility/EQ'
  | 'Modulation'
  | 'Delay'
  | 'Reverb';

/** The parameter takes effect only while the sync switch at wire index `index` is `sync`. */
export type SyncDependency = { index: number; sync: 'on' | 'off' };

export type FxRange = {
  kind: 'range';
  name: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  decimals: number;
  /** travel = ((value − min) / (max − min)) ^ skew; linear without one. */
  skew?: number;
  dependsOn?: SyncDependency;
};
export type FxChoice = {
  kind: 'choice';
  name: string;
  options: readonly string[];
  dependsOn?: SyncDependency;
};
export type FxParam = FxRange | FxChoice;

export type FxModel = {
  /** The id sent in type 136 and reported in state fields 48–52. */
  id: number;
  name: string;
  category: FxCategory;
  /** The FX Blocks that offer this Model. */
  blocks: readonly FxBlock[];
  /** In wire order: the index of a write (99), a report and a read (138). */
  params: readonly FxParam[];
  /** Wire indices in the order to show them. */
  displayOrder: readonly number[];
  /** Labelled clusters for the stage panel; each Parameter is in exactly one. */
  groups?: readonly FxParamGroup[];
};

/** A Parameter Group: a name and the wire indices of its Parameters, in order. */
export type FxParamGroup = { name: string; params: readonly number[] };

const OUTPUT_NAMES = new Set(['Mix', 'Level', 'Volume', 'Output', 'Blend', 'Boost']);

/**
 * The clusters of a Model in layout order. A grouped Model lists its groups in order with
 * Output last; an ungrouped one is a single unnamed cluster of `displayOrder` with the
 * output-type Parameters (Mix, Level, Volume, Output, Blend, Boost) moved to the end.
 */
export function layoutGroups(model: FxModel): FxParamGroup[] {
  if (model.groups) {
    return [
      ...model.groups.filter((g) => g.name !== 'Output'),
      ...model.groups.filter((g) => g.name === 'Output'),
    ];
  }
  const isOutput = (i: number) => OUTPUT_NAMES.has(model.params[i]!.name);
  return [
    {
      name: '',
      params: [
        ...model.displayOrder.filter((i) => !isOutput(i)),
        ...model.displayOrder.filter(isOutput),
      ],
    },
  ];
}

/** The wire indices of a Model in layout order. */
export const layoutOrder = (model: FxModel): number[] =>
  layoutGroups(model).flatMap((g) => g.params);

/** Whether a choice is an on/off switch: option 0 is off, 1 is on. */
export const isSwitchParam = (param: FxParam) =>
  param.kind === 'choice' && param.options.join() === 'Off,On';

/**
 * The Knob's scale for a parameter, in display units. A choice's value is the index
 * of its option. Snapping and the skewed travel are `knobValue`'s.
 */
export function knobScaleFor(param: FxParam): KnobScale {
  if (param.kind === 'choice') return { min: 0, max: param.options.length - 1, step: 1 };
  const { min, max, step, skew } = param;
  return { min, max, step, ...(skew !== undefined && { skew }) };
}

/** A parameter's value as the wire's 0–1 knob travel, snapped first. */
export function paramToTravel(param: FxParam, value: number): number {
  const scale = knobScaleFor(param);
  return valueToPosition(snap(value, scale), scale);
}

/** The inverse of `paramToTravel`; the value lands on its step. */
export const travelToParam = (param: FxParam, travel: number) =>
  positionToValue(Math.min(1, Math.max(0, travel)), knobScaleFor(param));

const BY_ID = new Map(FX_MODELS.map((m) => [m.id, m]));

export const fxModelById = (id: number): FxModel | undefined => BY_ID.get(id);

export const fxModelsFor = (block: FxBlock): FxModel[] =>
  FX_MODELS.filter((m) => m.blocks.includes(block));

/** In a Pre FX block the Utility/EQ Models count as Utility. */
export const fxCategoryIn = (model: FxModel, block: FxBlock): FxCategory =>
  model.category === 'Utility/EQ' && block.startsWith('pre') ? 'Utility' : model.category;

/** The FX Block's position on the wire: 0–4 in writes and reads. */
export const fxSlot = (block: FxBlock) => FX_BLOCKS.indexOf(block);
/** The number type 31 switches the FX Block with. */
export const fxEnableSlot = (block: FxBlock) => fxSlot(block) + 4;

/**
 * Whether a parameter takes effect, given every parameter's value in wire order. A
 * choice's value is the index of its option.
 */
export function isParamEnabled(model: FxModel, index: number, values: readonly number[]): boolean {
  const dependency = model.params[index]?.dependsOn;
  if (!dependency) return true;
  const sync = model.params[dependency.index];
  const label = sync?.kind === 'choice' ? sync.options[values[dependency.index] ?? 0] : undefined;
  return (label?.toLowerCase() === 'on') === (dependency.sync === 'on');
}
