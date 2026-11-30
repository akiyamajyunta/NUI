import { fuse, type FuseOptions } from '@/fusion/fuse';
import {
  fusionParamsForComparePreset,
  MASK_OVERRIDE_COMPARE_PRESETS,
  type MaskOverrideComparePreset,
} from '@/config/maskOverrideComparePresets';
import { DEFAULT_MASK_POST_PROCESS_STAGE } from '@/fusion/maskPostProcessStage';
import type { FusionParams, FusionResult } from '@/types';

export type MaskOverrideCompareCell = {
  preset: MaskOverrideComparePreset;
  result: FusionResult;
  overrideUri: string | null;
};

export type RunMaskOverrideCompareOpts = {
  nearUri: string;
  farUri: string;
  baseParams: FusionParams;
  outputLongSide: number;
  fuseOptions: Omit<FuseOptions, 'saveDebug'>;
  onProgress?: (index: number, total: number, preset: MaskOverrideComparePreset) => void;
};

export async function runMaskOverrideCompare(
  opts: RunMaskOverrideCompareOpts,
): Promise<MaskOverrideCompareCell[]> {
  const presets = [...MASK_OVERRIDE_COMPARE_PRESETS];
  const out: MaskOverrideCompareCell[] = [];
  for (let i = 0; i < presets.length; i += 1) {
    const preset = presets[i];
    opts.onProgress?.(i + 1, presets.length, preset);
    const params = fusionParamsForComparePreset(opts.baseParams, preset);
    const result = await fuse(opts.nearUri, opts.farUri, params, undefined, opts.outputLongSide, {
      ...opts.fuseOptions,
      saveDebug: true,
      maskPostProcess: DEFAULT_MASK_POST_PROCESS_STAGE,
    });
    out.push({ preset, result, overrideUri: null });
  }
  return out;
}

export function compareCellOverridePercent(cell: MaskOverrideCompareCell): string {
  if (!cell.preset.patch.maskConnectedOverride || !cell.result.maskOverride) {
    return '—';
  }
  return `${(cell.result.maskOverride.overrideRatio * 100).toFixed(1)}%`;
}