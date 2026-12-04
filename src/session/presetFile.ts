/** Preset Files (spec §8). `nanopreset.schema.json` documents the format and checks it. */
import { FX_BLOCKS, fxModelById, type FxParam } from '../codec/index.ts';
import schema from './nanopreset.schema.json' with { type: 'json' };
import type { PresetSettings } from './presetSettings.ts';

const FORMAT = 'livecues-nanoeditor-preset';
const VERSION = 1;
/** DrD85's editor names its own files so; they name slots differently, and are not converted. */
const OTHER_FORMAT = 'nano-cortex-preset';

export type PresetFileProblem =
  | { kind: 'notJson' | 'notPresetFile' | 'otherEditor' }
  | { kind: 'version'; version: string }
  /** `path` is of the field, dot-separated. */
  | { kind: 'missing' | 'invalid'; path: string };

export type PresetFile = { name: string; settings: PresetSettings };

type About = { firmware: string; name: string; exported: Date };

function shown(param: FxParam, value: number): string {
  if (param.kind === 'choice') return param.options[value] ?? String(value);
  const number = value.toFixed(param.decimals);
  return param.unit ? `${number} ${param.unit}` : number;
}

/** The file's content, ready for `JSON.stringify`. */
export function presetFile(settings: PresetSettings, { firmware, name, exported }: About) {
  const fxBlocks = Object.fromEntries(
    FX_BLOCKS.flatMap((block) => {
      const fx = settings.fxBlocks[block];
      if (!fx) return [];
      const model = fxModelById(fx.model);
      const display =
        model &&
        fx.values &&
        Object.fromEntries(model.params.map((p, i) => [p.name, shown(p, fx.values![i]!)]));
      return [
        [block, { ...fx, ...(model && { modelName: model.name }), ...(display && { display }) }],
      ];
    }),
  );
  const head = { format: FORMAT, version: VERSION, firmware, name };
  return { ...head, exported: exported.toISOString(), ...settings, fxBlocks };
}

export const presetFileName = (name: string) =>
  `${name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'Preset'}.nanopreset.json`;

/** The parts of JSON Schema that `nanopreset.schema.json` uses to check. */
type Schema = {
  $ref?: string;
  const?: unknown;
  anyOf?: Schema[];
  type?: string | string[];
  minimum?: number;
  maximum?: number;
  required?: string[];
  properties?: Record<string, Schema>;
  items?: Schema;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function hasType(value: unknown, type: string): boolean {
  if (type === 'null') return value === null;
  if (type === 'array') return Array.isArray(value);
  if (type === 'object') return isObject(value);
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'number') return Number.isFinite(value);
  return typeof value === type;
}

const join = (path: string, key: string) => (path ? `${path}.${key}` : key);

/** The first thing wrong with `value`, if anything is. */
function check(value: unknown, rule: Schema, path: string): PresetFileProblem | null {
  if (rule.$ref) {
    const defs = schema.$defs as Record<string, unknown>;
    return check(value, defs[rule.$ref.replace('#/$defs/', '')] as Schema, path);
  }
  const invalid: PresetFileProblem = { kind: 'invalid', path };
  if (rule.const !== undefined && value !== rule.const) return invalid;
  if (rule.anyOf && rule.anyOf.every((option) => check(value, option, path))) return invalid;
  if (rule.type && ![rule.type].flat().some((type) => hasType(value, type))) return invalid;
  if (typeof value === 'number') {
    if (value < (rule.minimum ?? value) || value > (rule.maximum ?? value)) return invalid;
  }
  if (Array.isArray(value) && rule.items) {
    for (const [i, item] of value.entries()) {
      const problem = check(item, rule.items, join(path, String(i)));
      if (problem) return problem;
    }
  }
  if (!isObject(value)) return null;
  const missing = rule.required?.find((key) => !(key in value));
  if (missing) return { kind: 'missing', path: join(path, missing) };
  for (const [key, property] of Object.entries(rule.properties ?? {})) {
    const problem = key in value ? check(value[key], property, join(path, key)) : null;
    if (problem) return problem;
  }
  return null;
}

/** What the schema cannot say: that the Models and their values fit the FX Blocks. */
function checkModels(settings: PresetSettings): PresetFileProblem | null {
  for (const block of FX_BLOCKS) {
    const fx = settings.fxBlocks[block];
    // A Model of a newer firmware is left to the import to warn about.
    const model = fx && fxModelById(fx.model);
    if (!model) continue;
    const path = `fxBlocks.${block}`;
    if (!model.blocks.includes(block)) return { kind: 'invalid', path: `${path}.model` };
    if (fx.values && fx.values.length !== model.params.length) {
      return { kind: 'invalid', path: `${path}.values` };
    }
  }
  return null;
}

export function parsePresetFile(
  text: string,
): { ok: true; file: PresetFile } | { ok: false; problem: PresetFileProblem } {
  const fail = (problem: PresetFileProblem) => ({ ok: false, problem }) as const;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fail({ kind: 'notJson' });
  }
  if (!isObject(data)) return fail({ kind: 'notPresetFile' });
  if (data.format === OTHER_FORMAT) return fail({ kind: 'otherEditor' });
  if (data.format !== FORMAT) return fail({ kind: 'notPresetFile' });
  if (data.version !== VERSION) return fail({ kind: 'version', version: String(data.version) });
  const problem = check(data, schema as unknown as Schema, '');
  if (problem) return fail(problem);

  // The schema vouches for the shape; what is only for people is dropped.
  const { name, gate, capture, amp, cabIr, fxBlocks } = data as unknown as PresetSettings & {
    name: string;
  };
  const blocks = FX_BLOCKS.flatMap((block) => {
    const fx = fxBlocks[block];
    if (!fx) return [];
    const { model, enabled, values } = fx;
    return [[block, { model, enabled, ...(values && { values }) }]];
  });
  const settings = { gate, capture, amp, cabIr, fxBlocks: Object.fromEntries(blocks) };
  const wrong = checkModels(settings);
  return wrong ? fail(wrong) : { ok: true, file: { name, settings } };
}
