/** The stages of the Signal Chain, in signal order, as the editor shows them. */
import {
  FX_BLOCKS,
  fxCategoryIn,
  fxModelById,
  type FxBlock,
  type FxCategory,
  type LoadedPreset,
} from '../../codec';
import { t, type StringKey } from '../../strings';
import type { Category } from '../../ui/categories';

export type StageId = 'gate' | 'capture' | 'amp' | 'cab' | FxBlock;

const [PRE1, PRE2, ...POST] = FX_BLOCKS;
export const STAGES: readonly StageId[] = ['gate', PRE1, PRE2, 'capture', 'amp', 'cab', ...POST];

export const stageName = (stage: StageId) => t(`stage.${stage}` satisfies StringKey);

const CATEGORY_OF: Record<FxCategory, Category> = {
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

export type Stage = { on: boolean; model?: string; category?: Category };

export function stageOf(preset: LoadedPreset, id: StageId): Stage {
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
      const category = CATEGORY_OF[fxCategoryIn(model, id)];
      return { on: enabled, model: model.name, category };
    }
  }
}
