import { DEFAULT_FUSION_PARAMS } from '@/config/constants';
import { effectiveMaskBlurRadius } from '@/fusion/maskBlurScale';

describe('effectiveMaskBlurRadius', () => {
  it('既定OFFでは maskBlurRadius をそのまま返す', () => {
    expect(
      effectiveMaskBlurRadius(DEFAULT_FUSION_PARAMS, 1440, 1920),
    ).toBe(DEFAULT_FUSION_PARAMS.maskBlurRadius);
  });

  it('ONかつプレビュー長辺1024では換算1で変化なし', () => {
    const p = { ...DEFAULT_FUSION_PARAMS, maskBlurScaleByRes: true };
    expect(effectiveMaskBlurRadius(p, 768, 1024)).toBe(2);
  });

  it('ONかつフル長辺1920では作業長辺比で縮む', () => {
    const p = { ...DEFAULT_FUSION_PARAMS, maskBlurScaleByRes: true };
    const sigma = effectiveMaskBlurRadius(p, 1440, 1920);
    expect(sigma).toBeCloseTo(2 * (1024 / 1920), 5);
  });
});