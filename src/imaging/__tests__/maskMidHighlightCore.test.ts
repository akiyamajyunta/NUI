import {
  colorizeMaskMidHighlightRgba,
  isMaskMidValue,
  MASK_MID_HIGHLIGHT_RGB,
} from '@/imaging/maskMidHighlightCore';

describe('maskMidHighlightCore', () => {
  it('0.1〜0.9 のみ中間とみなす', () => {
    expect(isMaskMidValue(0)).toBe(false);
    expect(isMaskMidValue(0.1)).toBe(false);
    expect(isMaskMidValue(0.5)).toBe(true);
    expect(isMaskMidValue(0.9)).toBe(false);
    expect(isMaskMidValue(1)).toBe(false);
  });

  it('中間画素を色付け、端はグレー', () => {
    // 1x3: FAR=0, mid=128, NEAR=255
    const src = new Uint8Array([
      0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255,
    ]);
    const out = colorizeMaskMidHighlightRgba(src, 3, 1);
    expect(out[0]).toBe(0);
    expect(out[1]).toBe(0);
    expect(out[2]).toBe(0);
    expect(out[4]).not.toBe(128);
    expect(out[4]).toBeGreaterThan(128);
    expect(out[5]).toBeLessThan(128);
    expect(out[8]).toBe(255);
    expect(out[9]).toBe(255);
    expect(out[10]).toBe(255);
    expect(MASK_MID_HIGHLIGHT_RGB.r).toBe(255);
  });
});
