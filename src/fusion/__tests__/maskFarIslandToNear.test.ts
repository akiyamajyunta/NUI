import {
  DIAG_FAR_ISLAND_MAX_AREA_PX,
  FAR_MASK_LT_HALF_BYTE,
  replaceSmallFarIslandsRgba,
} from '@/fusion/maskFarIslandToNearCore';
import { NEAR_MASK_ONE_THRESHOLD } from '@/fusion/maskNearExpandCore';

describe('replaceSmallFarIslandsRgba', () => {
  it('100px以下のR<0.5島だけNEAR=1化する', () => {
    const w = 7;
    const h = 5;
    const stride = 4;
    const rgba = new Uint8Array(w * h * stride);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const g = 200;
        const i = (y * w + x) * stride;
        rgba[i] = g;
        rgba[i + 1] = g;
        rgba[i + 2] = g;
      }
    }
    const speck = (1 * w + 3) * stride;
    rgba[speck] = FAR_MASK_LT_HALF_BYTE - 1;
    rgba[speck + 1] = rgba[speck];
    rgba[speck + 2] = rgba[speck];
    const out = replaceSmallFarIslandsRgba(rgba, w, h, stride, DIAG_FAR_ISLAND_MAX_AREA_PX);
    expect(out[speck]).toBe(NEAR_MASK_ONE_THRESHOLD);
  });

  it('面積上限超えのFAR島は残す', () => {
    const w = 4;
    const h = 2;
    const stride = 4;
    const rgba = new Uint8Array(w * h * stride).fill(200);
    for (let x = 0; x < w; x += 1) {
      const i = x * stride;
      rgba[i] = FAR_MASK_LT_HALF_BYTE - 1;
      rgba[i + 1] = rgba[i];
      rgba[i + 2] = rgba[i];
    }
    const out = replaceSmallFarIslandsRgba(rgba, w, h, stride, 2);
    expect(out[0]).toBeLessThan(FAR_MASK_LT_HALF_BYTE);
  });
});