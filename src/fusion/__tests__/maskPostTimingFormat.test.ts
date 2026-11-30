import { formatMaskPostBreakdownLine } from '@/fusion/maskPostTimingFormat';

describe('formatMaskPostBreakdownLine', () => {
  it('後処理内訳を1行に出す', () => {
    const line = formatMaskPostBreakdownLine({
      loadMs: 0,
      alignMs: 0,
      sharpnessMs: 0,
      blendMs: 0,
      encodeMs: 0,
      totalMs: 0,
      maskLowTextureFillMs: 10,
      maskHoleFillMs: 0,
      maskMorphCloseMs: 0,
      maskOverrideMs: 40,
      maskSilhouetteMs: 330,
    });
    expect(line).toContain('sil330ms');
    expect(line).toContain('連40');
  });
});