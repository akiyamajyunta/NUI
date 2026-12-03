import { dilateMaskRgba } from '@/fusion/maskMorphCloseCore';

/** 診断: NEAR=1 領域を外へ広げる半径（px） */
export const DIAG_NEAR_MASK_EXPAND_RADIUS_PX = 2;

/** マスク輝度がこの値以上を NEAR=1 とみなす */
export const NEAR_MASK_ONE_THRESHOLD = 254;

/** NEAR=1 の連結領域だけを半径 radius で max 膨張し、元マスクと max 合成 */
export function expandNearOneRegionsRgba(
  rgba: Uint8Array,
  w: number,
  h: number,
  stride = 4,
  radius = DIAG_NEAR_MASK_EXPAND_RADIUS_PX,
): Uint8Array {
  const binRgba = new Uint8Array(w * h * stride);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const g = rgba[(y * w + x) * stride];
      const v = g >= NEAR_MASK_ONE_THRESHOLD ? 255 : 0;
      const i = (y * w + x) * stride;
      binRgba[i] = v;
      binRgba[i + 1] = v;
      binRgba[i + 2] = v;
      binRgba[i + 3] = 255;
    }
  }
  const dilated = dilateMaskRgba(binRgba, w, h, stride, radius);
  const out = new Uint8Array(rgba);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * stride;
      const boosted = Math.max(rgba[i], dilated[i]);
      out[i] = boosted;
      out[i + 1] = boosted;
      out[i + 2] = boosted;
    }
  }
  return out;
}