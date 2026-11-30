import {
  DEFAULT_MASK_POST_PROCESS_STAGE,
  maskPostProcessForStage,
  type MaskPostProcessRuntime,
} from '@/fusion/maskPostProcessStage';
import type { FusionParams } from '@/types';

/** 旧設定比較用: NEARフォールバック／穴埋め／closing すべて OFF */
export const MASK_LEGACY_OLD_RUNTIME: MaskPostProcessRuntime = {
  stage: 'C',
  holeFillEnabled: false,
  morphCloseEnabled: false,
  nearFallbackEnabled: false,
};

export type MaskLegacyComparePreset = {
  id: string;
  label: string;
  maskPostProcessRuntime: MaskPostProcessRuntime;
  patch: Pick<FusionParams, 'maskConnectedOverride' | 'maskSilhouetteEnabled'>;
};

export const MASK_LEGACY_COMPARE_PRESETS: readonly MaskLegacyComparePreset[] = [
  {
    id: 'old',
    label: '1: 旧設定',
    maskPostProcessRuntime: MASK_LEGACY_OLD_RUNTIME,
    patch: { maskConnectedOverride: false, maskSilhouetteEnabled: false },
  },
  {
    id: 'c',
    label: '2: 段階C',
    maskPostProcessRuntime: maskPostProcessForStage(DEFAULT_MASK_POST_PROCESS_STAGE),
    patch: { maskConnectedOverride: false, maskSilhouetteEnabled: false },
  },
  {
    id: 'c-override',
    label: '3: 段階C＋連結',
    maskPostProcessRuntime: maskPostProcessForStage(DEFAULT_MASK_POST_PROCESS_STAGE),
    patch: { maskConnectedOverride: true, maskSilhouetteEnabled: false },
  },
  {
    id: 'c-silhouette',
    label: '4: 段階C＋シルエット',
    maskPostProcessRuntime: maskPostProcessForStage(DEFAULT_MASK_POST_PROCESS_STAGE),
    patch: { maskConnectedOverride: false, maskSilhouetteEnabled: true },
  },
] as const;

export function fusionParamsForLegacyComparePreset(
  base: FusionParams,
  preset: MaskLegacyComparePreset,
): FusionParams {
  return { ...base, ...preset.patch };
}