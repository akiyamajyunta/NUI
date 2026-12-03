import { NEAR_MASK_ONE_THRESHOLD } from '@/fusion/maskNearExpandCore';

/** 診断: R<0.5 の孤立島を NEAR=1 化する面積上限（px） */
export const DIAG_FAR_ISLAND_MAX_AREA_PX = 100;

/** FAR 寄り（R/255 < 0.5）とみなす上限（未満） */
export const FAR_MASK_LT_HALF_BYTE = 128;

function isFarPixel(gray: number): boolean {
  return gray < FAR_MASK_LT_HALF_BYTE;
}

/** 被写体判定なし: R<0.5 の4連結成分のうち面積≤maxArea を NEAR=1 に */
export function replaceSmallFarIslandsRgba(
  rgba: Uint8Array,
  w: number,
  h: number,
  stride = 4,
  maxArea = DIAG_FAR_ISLAND_MAX_AREA_PX,
): Uint8Array {
  const out = new Uint8Array(rgba);
  const seen = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = y * w + x;
      if (seen[idx]) continue;
      const o = idx * stride;
      const g = rgba[o]!;
      if (!isFarPixel(g)) {
        seen[idx] = 1;
        continue;
      }
      const q: number[] = [idx];
      const comp: number[] = [idx];
      seen[idx] = 1;
      let head = 0;
      let abort = false;
      while (head < q.length) {
        if (comp.length > maxArea) {
          abort = true;
          break;
        }
        const cur = q[head]!;
        head += 1;
        const cx = cur % w;
        const cy = (cur - cx) / w;
        const push = (nx: number, ny: number) => {
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
          const ni = ny * w + nx;
          if (seen[ni]) return;
          const go = out[ni * stride]!;
          if (!isFarPixel(go)) {
            seen[ni] = 1;
            return;
          }
          seen[ni] = 1;
          comp.push(ni);
          q.push(ni);
        };
        push(cx - 1, cy);
        push(cx + 1, cy);
        push(cx, cy - 1);
        push(cx, cy + 1);
      }
      if (!abort && comp.length <= maxArea) {
        for (const pi of comp) {
          const po = pi * stride;
          out[po] = NEAR_MASK_ONE_THRESHOLD;
          out[po + 1] = NEAR_MASK_ONE_THRESHOLD;
          out[po + 2] = NEAR_MASK_ONE_THRESHOLD;
        }
      }
    }
  }
  return out;
}