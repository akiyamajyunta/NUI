import { MASK_LOW_TEXTURE_LO } from '@/config/constants';
import { decodeSharpness } from '@/fusion/maskCore';
import type { NormalizedPoint } from '@/types';

export const CONTOUR_BAND_WIDTH_OUTPUT_PX = 20;
/** 合成マスクRチャネルで NEAR 寄り（白側）とみなす下限（ブレンド mix の m に一致） */
export const BLEND_MASK_NEAR_MIN_R = 0.5;
export const MID_BAND_LO = 0.1;
export const MID_BAND_HI = 0.9;
/** 被写体NEAR成分がこれ未満(解析画像比%)なら混合帯上位成分へ切替 */
export const NEAR_CONTOUR_MIN_PERCENT = 3;

function clampPixel(v: number, max: number): number {
  return Math.min(max, Math.max(0, Math.round(v)));
}

export function buildLowTextureMaskFromSharpR(
  sNearR: Float32Array,
  sFarR: Float32Array,
  w: number,
  h: number,
  lo = MASK_LOW_TEXTURE_LO,
): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    const sn = decodeSharpness(sNearR[i]!);
    const sf = decodeSharpness(sFarR[i]!);
    out[i] = sn + sf < lo ? 1 : 0;
  }
  return out;
}

/** 被写体点から R≥BLEND_MASK_NEAR_MIN_R の4連結成分（解析解像度・ブレンドNEAR側） */
export function buildNearComponentAtSubject(
  maskR: Float32Array,
  w: number,
  h: number,
  point: NormalizedPoint,
): Uint8Array | null {
  if (w < 1 || h < 1) return null;
  const isBlendNear = (i: number) => maskR[i]! >= BLEND_MASK_NEAR_MIN_R;
  const sx = clampPixel(point.x * (w - 1), w - 1);
  const sy = clampPixel(point.y * (h - 1), h - 1);
  let seed = sy * w + sx;
  if (!isBlendNear(seed)) {
    const seen = new Uint8Array(w * h);
    const q: number[] = [seed];
    seen[seed] = 1;
    let head = 0;
    let found: number | null = null;
    while (head < q.length) {
      const idx = q[head]!;
      head += 1;
      if (isBlendNear(idx)) {
        found = idx;
        break;
      }
      const x = idx % w;
      const y = (idx - x) / w;
      const push = (nx: number, ny: number) => {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
        const ni = ny * w + nx;
        if (seen[ni]) return;
        seen[ni] = 1;
        q.push(ni);
      };
      push(x - 1, y);
      push(x + 1, y);
      push(x, y - 1);
      push(x, y + 1);
    }
    if (found == null) return null;
    seed = found;
  }
  const comp = new Uint8Array(w * h);
  const q: number[] = [seed];
  comp[seed] = 1;
  let head = 0;
  while (head < q.length) {
    const idx = q[head]!;
    head += 1;
    const x = idx % w;
    const y = (idx - x) / w;
    const push = (nx: number, ny: number) => {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
      const ni = ny * w + nx;
      if (comp[ni]) return;
      if (!isBlendNear(ni)) return;
      comp[ni] = 1;
      q.push(ni);
    };
    push(x - 1, y);
    push(x + 1, y);
    push(x, y - 1);
    push(x, y + 1);
  }
  return comp;
}

export function countMaskedPixels(mask: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i]) n += 1;
  }
  return n;
}

/** 成分境界から bandPx 以内を1とする帯マスク */
export function buildBoundaryBandMask(
  component: Uint8Array,
  w: number,
  h: number,
  bandPx: number,
): Uint8Array {
  const band = new Uint8Array(w * h);
  if (bandPx < 1) return band;
  const boundary: number[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (!component[i]) continue;
      let onEdge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      if (!onEdge && x > 0 && !component[i - 1]) onEdge = true;
      if (!onEdge && x < w - 1 && !component[i + 1]) onEdge = true;
      if (!onEdge && y > 0 && !component[i - w]) onEdge = true;
      if (!onEdge && y < h - 1 && !component[i + w]) onEdge = true;
      if (onEdge) boundary.push(i);
    }
  }
  for (const i of boundary) band[i] = 1;
  let q = [...boundary];
  for (let d = 1; d < bandPx; d += 1) {
    const next: number[] = [];
    for (const idx of q) {
      const x = idx % w;
      const y = (idx - x) / w;
      const push = (nx: number, ny: number) => {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
        const ni = ny * w + nx;
        if (band[ni]) return;
        band[ni] = 1;
        next.push(ni);
      };
      push(x - 1, y);
      push(x + 1, y);
      push(x, y - 1);
      push(x, y + 1);
    }
    q = next;
  }
  return band;
}

function isMidBandPixel(maskR: Float32Array, i: number): boolean {
  const v = maskR[i]!;
  return v >= MID_BAND_LO && v <= MID_BAND_HI;
}

/** 列1マスクの混合帯(0.1〜0.9)連結成分を面積順に上位 topCount 個の和集合 */
export function buildUnionOfTopMidBandComponents(
  maskR: Float32Array,
  w: number,
  h: number,
  topCount: number,
): Uint8Array | null {
  if (w < 1 || h < 1 || topCount < 1) return null;
  const visited = new Uint8Array(w * h);
  const components: { size: number; pixels: number[] }[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const seed = y * w + x;
      if (visited[seed] || !isMidBandPixel(maskR, seed)) continue;
      const pixels: number[] = [];
      visited[seed] = 1;
      const q = [seed];
      let head = 0;
      while (head < q.length) {
        const idx = q[head]!;
        head += 1;
        pixels.push(idx);
        const cx = idx % w;
        const cy = (idx - cx) / w;
        const push = (nx: number, ny: number) => {
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
          const ni = ny * w + nx;
          if (visited[ni] || !isMidBandPixel(maskR, ni)) return;
          visited[ni] = 1;
          q.push(ni);
        };
        push(cx - 1, cy);
        push(cx + 1, cy);
        push(cx, cy - 1);
        push(cx, cy + 1);
      }
      components.push({ size: pixels.length, pixels });
    }
  }
  if (components.length < 1) return null;
  components.sort((a, b) => b.size - a.size);
  const union = new Uint8Array(w * h);
  const take = Math.min(topCount, components.length);
  for (let c = 0; c < take; c += 1) {
    for (const idx of components[c]!.pixels) union[idx] = 1;
  }
  return union;
}