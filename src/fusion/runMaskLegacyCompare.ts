import { fuse, type FuseOptions } from '@/fusion/fuse';
import {
  fusionParamsForLegacyComparePreset,
  MASK_LEGACY_COMPARE_PRESETS,
  type MaskLegacyComparePreset,
} from '@/config/maskLegacyComparePresets';
import { loadImage } from '@/imaging/loadImage';
import { maskBucketStatsFromImage } from '@/perf/fusionDiagnostics';
import type { FusionParams, FusionResult, NormalizedPoint } from '@/types';

export type MaskLegacyCompareCell = {
  preset: MaskLegacyComparePreset;
  result: FusionResult;
  subjectBlendPct: number | null;
};

export type RunMaskLegacyCompareOpts = {
  nearUri: string;
  farUri: string;
  baseParams: FusionParams;
  outputLongSide: number;
  fuseOptions: Omit<FuseOptions, 'saveDebug' | 'maskPostProcess' | 'maskPostProcessRuntime'>;
  subjectPoint: NormalizedPoint;
  backgroundPoint?: NormalizedPoint;
  onProgress?: (index: number, total: number, preset: MaskLegacyComparePreset) => void;
};

async function subjectBlendFromResult(
  result: FusionResult,
  subjectPoint: NormalizedPoint,
  backgroundPoint?: NormalizedPoint,
): Promise<number | null> {
  const maskUri = result.debug?.maskUri;
  if (!maskUri) return null;
  const mask = (await loadImage(maskUri)).image;
  const stats = maskBucketStatsFromImage(mask, subjectPoint, backgroundPoint);
  return stats.midAtSubject;
}

export async function runMaskLegacyCompare(
  opts: RunMaskLegacyCompareOpts,
): Promise<MaskLegacyCompareCell[]> {
  const presets = [...MASK_LEGACY_COMPARE_PRESETS];
  const out: MaskLegacyCompareCell[] = [];
  for (let i = 0; i < presets.length; i += 1) {
    const preset = presets[i];
    opts.onProgress?.(i + 1, presets.length, preset);
    const params = fusionParamsForLegacyComparePreset(opts.baseParams, preset);
    const result = await fuse(opts.nearUri, opts.farUri, params, undefined, opts.outputLongSide, {
      ...opts.fuseOptions,
      saveDebug: true,
      subjectPoint: opts.subjectPoint,
      maskPostProcessRuntime: preset.maskPostProcessRuntime,
    });
    const subjectBlendPct = await subjectBlendFromResult(
      result,
      opts.subjectPoint,
      opts.backgroundPoint,
    );
    out.push({ preset, result, subjectBlendPct });
  }
  return out;
}

export function formatLegacySubjectBlendPct(pct: number | null): string {
  if (pct == null) return '—';
  return `${(pct * 100).toFixed(1)}%`;
}