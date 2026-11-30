import { MASK_OVERRIDE_COLOR_DIFF_MIN, MASK_OVERRIDE_M0_MAX } from '@/config/constants';
import { decodeSharpness } from '@/fusion/maskCore';
import { breakdownToPercent, type FloodRejectPct } from '@/fusion/floodFillDiag';
import { floodFillFromSubject, subjectPixel } from '@/fusion/floodFillCore';
import type { FusionParams, NormalizedPoint } from '@/types';

export type MaskOverrideStats = {
  overrideRatio: number;
  floodCount: number;
  colorFixCount: number;
  floodRejectPct: FloodRejectPct;
};

function rgbAt(bytes: Uint8Array, w: number, x: number, y: number): [number, number, number] {
  const i = (y * w + x) * 4;
  return [bytes[i] / 255, bytes[i + 1] / 255, bytes[i + 2] / 255];
}

function colorDist(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function farSharpness(bytes: Uint8Array, w: number, x: number, y: number): number {
  return decodeSharpness(bytes[(y * w + x) * 4] / 255);
}

function withinRadius(
  x: number,
  y: number,
  sx: number,
  sy: number,
  maxRadiusPx: number,
): boolean {
  const dx = x - sx;
  const dy = y - sy;
  return dx * dx + dy * dy <= maxRadiusPx * maxRadiusPx;
}

/** マスク単チャンネル（R）・RGBA 入力。上書きフラグは画素ごとに 1 */
export function applyMaskOverridesCpu(
  maskBytes: Uint8Array,
  nearBytes: Uint8Array,
  farBytes: Uint8Array,
  nearSharp: Uint8Array,
  farSharp: Uint8Array,
  rawBytes: Uint8Array,
  w: number,
  h: number,
  subjectPoint: NormalizedPoint,
  params: Pick<
    FusionParams,
    'maskOverrideColorDist' | 'maskOverrideMaxRadiusPx' | 'maskOverrideFarSharpMax'
  >,
): {
  maskOut: Uint8Array;
  overrideFlags: Uint8Array;
  reasonMap: Uint8Array;
  stats: MaskOverrideStats;
} {
  const n = w * h;
  const maskOut = new Uint8Array(maskBytes);
  const overrideFlags = new Uint8Array(n);
  const { x: sx, y: sy } = subjectPixel(subjectPoint, w, h);
  const floodResult = floodFillFromSubject({
    nearBytes,
    nearSharp,
    farSharp,
    w,
    h,
    subjectPoint,
    colorDistMax: params.maskOverrideColorDist,
    maxRadiusPx: params.maskOverrideMaxRadiusPx,
    farSharpMax: params.maskOverrideFarSharpMax,
  });

  let floodCount = 0;
  let colorFixCount = 0;
  let overrideCount = 0;
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    if (floodResult.flood[i]) {
      maskOut[o] = 255;
      maskOut[o + 1] = 255;
      maskOut[o + 2] = 255;
      overrideFlags[i] = 1;
      floodCount += 1;
      overrideCount += 1;
      continue;
    }
    const m0 = rawBytes[o + 2] / 255;
    if (m0 > MASK_OVERRIDE_M0_MAX) continue;
    const x = i % w;
    const y = Math.floor(i / w);
    if (!withinRadius(x, y, sx, sy, params.maskOverrideMaxRadiusPx)) continue;
    if (farSharpness(farSharp, w, x, y) > params.maskOverrideFarSharpMax) continue;
    const near = rgbAt(nearBytes, w, x, y);
    const far = rgbAt(farBytes, w, x, y);
    if (colorDist(near, far) < MASK_OVERRIDE_COLOR_DIFF_MIN) continue;
    maskOut[o] = 255;
    maskOut[o + 1] = 255;
    maskOut[o + 2] = 255;
    overrideFlags[i] = 1;
    colorFixCount += 1;
    overrideCount += 1;
  }

  const overrideRatio = n > 0 ? overrideCount / n : 0;
  return {
    maskOut,
    overrideFlags,
    reasonMap: floodResult.reasonMap,
    stats: {
      overrideRatio,
      floodCount,
      colorFixCount,
      floodRejectPct: breakdownToPercent(floodResult.breakdown),
    },
  };
}

export function overrideFlagsToRgba(flags: Uint8Array, w: number, h: number): Uint8Array {
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    const v = flags[i] ? 255 : 0;
    const o = i * 4;
    rgba[o] = v;
    rgba[o + 1] = v;
    rgba[o + 2] = v;
    rgba[o + 3] = 255;
  }
  return rgba;
}