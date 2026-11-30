import {
  fusionParamsForLegacyComparePreset,
  MASK_LEGACY_COMPARE_PRESETS,
  MASK_LEGACY_OLD_RUNTIME,
} from '@/config/maskLegacyComparePresets';
import { DEFAULT_FUSION_PARAMS } from '@/config/constants';

describe('maskLegacyComparePresets', () => {
  it('4 パターンを定義', () => {
    expect(MASK_LEGACY_COMPARE_PRESETS).toHaveLength(4);
  });

  it('旧設定は NEAR fb・穴・closing OFF', () => {
    expect(MASK_LEGACY_OLD_RUNTIME.nearFallbackEnabled).toBe(false);
    expect(MASK_LEGACY_OLD_RUNTIME.holeFillEnabled).toBe(false);
    expect(MASK_LEGACY_OLD_RUNTIME.morphCloseEnabled).toBe(false);
  });

  it('シルエットのみ ON にできる', () => {
    const p = MASK_LEGACY_COMPARE_PRESETS[3];
    const merged = fusionParamsForLegacyComparePreset(DEFAULT_FUSION_PARAMS, p);
    expect(merged.maskSilhouetteEnabled).toBe(true);
    expect(merged.maskConnectedOverride).toBe(false);
  });
});