import {
  fusionParamsForComparePreset,
  MASK_OVERRIDE_COMPARE_PRESETS,
} from '@/config/maskOverrideComparePresets';
import { DEFAULT_FUSION_PARAMS } from '@/config/constants';

describe('MASK_OVERRIDE_COMPARE_PRESETS', () => {
  it('4 設定', () => {
    expect(MASK_OVERRIDE_COMPARE_PRESETS).toHaveLength(4);
    expect(MASK_OVERRIDE_COMPARE_PRESETS[0].patch.maskConnectedOverride).toBe(false);
  });

  it('ベースは上書きされない他パラメータを維持', () => {
    const base = { ...DEFAULT_FUSION_PARAMS, threshold: 0.05 };
    const merged = fusionParamsForComparePreset(base, MASK_OVERRIDE_COMPARE_PRESETS[2]);
    expect(merged.threshold).toBe(0.05);
    expect(merged.maskOverrideMaxRadiusPx).toBe(240);
  });
});