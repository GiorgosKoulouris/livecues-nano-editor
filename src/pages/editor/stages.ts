/** The stages of the Signal Chain, in signal order, as the editor shows them. */
import { FX_BLOCKS, fxCategoryIn, fxModelById, type FxBlock, type FxCategory } from '../../codec';
import type { LivePreset } from '../../session';
import { t, type StringKey } from '../../strings';
import type { Category } from '../../ui/categories';

export type StageId = 'gate' | 'capture' | 'amp' | 'cab' | FxBlock;

const [PRE1, PRE2, ...POST] = FX_BLOCKS;
export const STAGES: readonly StageId[] = ['gate', PRE1, PRE2, 'capture', 'amp', 'cab', ...POST];

export const stageName = (stage: StageId) => t(`stage.${stage}` satisfies StringKey);

export const CATEGORY_OF: Record<FxCategory, Category> = {
  Overdrive: 'overdrive',
  Utility: 'utility',
  'Wah/Filter': 'wah',
  Compressor: 'compressor',
  Pitch: 'pitch',
  'Utility/EQ': 'eq',
  Modulation: 'modulation',
  Delay: 'delayReverb',
  Reverb: 'delayReverb',
};

/** How the Categories are arranged for choosing a Model, in the order shown. */
export const ROLES = [
  { role: 'Drive', categories: ['Overdrive'] },
  { role: 'Dynamics', categories: ['Compressor', 'Utility'] },
  { role: 'Tone', categories: ['Wah/Filter', 'Utility/EQ'] },
  { role: 'Pitch', categories: ['Pitch'] },
  { role: 'Modulation', categories: ['Modulation'] },
  { role: 'Time', categories: ['Delay', 'Reverb'] },
] as const satisfies readonly { role: string; categories: readonly FxCategory[] }[];

export type Role = (typeof ROLES)[number]['role'];

export const fxRoleName = (role: Role) => t(`fxRole.${role}` satisfies StringKey);

export const fxCategoryName = (category: FxCategory) =>
  t(`fxCategory.${category}` satisfies StringKey);

export type Stage = {
  on: boolean;
  model?: string;
  /** Which tint and glyph; `fxCategory` is the Category itself. */
  category?: Category;
  fxCategory?: FxCategory;
};

export function stageOf(preset: LivePreset, id: StageId): Stage {
  switch (id) {
    case 'gate':
      return { on: preset.gate.enabled };
    case 'capture':
      return { on: preset.capture.slot !== null };
    // The Amp has no bypass.
    case 'amp':
      return { on: true };
    case 'cab':
      return { on: preset.cabIr.slot !== null };
    default: {
      const { enabled, model: modelId } = preset.fxBlocks[id];
      const model = fxModelById(modelId);
      if (!model) return { on: enabled, model: t('chain.unknownModel') };
      const fxCategory = fxCategoryIn(model, id);
      return { on: enabled, model: model.name, category: CATEGORY_OF[fxCategory], fxCategory };
    }
  }
}
