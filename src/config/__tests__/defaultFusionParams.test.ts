import { DEFAULT_FUSION_PARAMS } from '@/config/constants';

describe('DEFAULT_FUSION_PARAMS.sharpFarAfterAlign', () => {
  it('本番既定は ON。列2の上書き（true を載せ直す）と同一', () => {
    expect(DEFAULT_FUSION_PARAMS.sharpFarAfterAlign).toBe(true);
    const column2 = { ...DEFAULT_FUSION_PARAMS, sharpFarAfterAlign: true as const };
    expect(column2).toEqual(DEFAULT_FUSION_PARAMS);
    expect(DEFAULT_FUSION_PARAMS.nearBias).toBe(0.02);
    expect(DEFAULT_FUSION_PARAMS.threshold).toBe(0.08);
    expect(DEFAULT_FUSION_PARAMS.maskBlurRadius).toBe(2);
    expect(DEFAULT_FUSION_PARAMS.haloShrink).toBe(0.01);
    expect(DEFAULT_FUSION_PARAMS.maskBlurScaleByRes).toBe(false);
  });
});
