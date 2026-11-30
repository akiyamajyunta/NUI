import type { FusionParams } from '@/types';

export type MaskOverrideComparePreset = {
  id: string;
  label: string;
  patch: Pick<
    FusionParams,
    'maskConnectedOverride' | 'maskOverrideColorDist' | 'maskOverrideMaxRadiusPx'
  >;
};

/** 結果画面「比較」ボタン用。スライダー既定値は変えない */
export const MASK_OVERRIDE_COMPARE_PRESETS: readonly MaskOverrideComparePreset[] = [
  {
    id: 'A',
    label: 'A: 連結OFF',
    patch: {
      maskConnectedOverride: false,
      maskOverrideColorDist: 0.14,
      maskOverrideMaxRadiusPx: 160,
    },
  },
  {
    id: '1',
    label: '① 0.14 / 160px',
    patch: {
      maskConnectedOverride: true,
      maskOverrideColorDist: 0.14,
      maskOverrideMaxRadiusPx: 160,
    },
  },
  {
    id: '2',
    label: '② 0.14 / 240px',
    patch: {
      maskConnectedOverride: true,
      maskOverrideColorDist: 0.14,
      maskOverrideMaxRadiusPx: 240,
    },
  },
  {
    id: '3',
    label: '③ 0.10 / 240px',
    patch: {
      maskConnectedOverride: true,
      maskOverrideColorDist: 0.1,
      maskOverrideMaxRadiusPx: 240,
    },
  },
] as const;

export function fusionParamsForComparePreset(
  base: FusionParams,
  preset: MaskOverrideComparePreset,
): FusionParams {
  return { ...base, ...preset.patch };
}