import { DISPLAY_BUFFER, displayNormalizedToBufferNormalized } from '@/imaging/displayPoint';
import {
  farSampleAt,
  POST_SCALE_TRANS_RANGE_PX,
  POST_SCALE_TRANS_STEP_PX,
  SUBJECT_EXCLUDE_RADIUS_FRAC,
  type GrayScalePair,
} from '@/perf/alignScaleDiagnosticCore';
import type { NormalizedPoint, PostScaleTranslationProbe } from '@/types';

/** 精密段は粗最良の周囲 ±1px */
export const POST_SCALE_FINE_RADIUS_PX = 1;
/** 放物線フィットの結果をこの刻みに丸める */
export const POST_SCALE_SUBPIXEL_STEP = 0.25;
/** 改善量がこれ未満なら平行移動を適用しない */
export const TRANSLATION_MIN_GAIN_DEFAULT = 0.003;

export function decideTranslationApply(
  dxOutput: number,
  dyOutput: number,
  nccBefore: number,
  nccAtShift: number,
  minGain: number,
): {
  minGain: number;
  applied: boolean;
  appliedDx: number;
  appliedDy: number;
  nccBefore: number;
  nccAfter: number;
} {
  const gain = nccAtShift - nccBefore;
  if (!(gain >= minGain) || !(nccAtShift > nccBefore)) {
    return {
      minGain,
      applied: false,
      appliedDx: 0,
      appliedDy: 0,
      nccBefore,
      nccAfter: nccBefore,
    };
  }
  return {
    minGain,
    applied: true,
    appliedDx: dxOutput,
    appliedDy: dyOutput,
    nccBefore,
    nccAfter: nccAtShift,
  };
}

type ShiftPlane = {
  w: number;
  h: number;
  indices: Int32Array;
  near: Float32Array;
  scaledFar: Float32Array;
  sumA: number;
  sumA2: number;
  count: number;
};

function subjectNorm(subjectDisplay: NormalizedPoint, w: number, h: number): NormalizedPoint {
  return displayNormalizedToBufferNormalized(subjectDisplay, w, h, DISPLAY_BUFFER);
}

function buildScaledFar(
  grayFar: Float32Array,
  w: number,
  h: number,
  scale: number,
): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const v = farSampleAt(grayFar, w, h, x, y, scale, 0, 0);
      out[y * w + x] = Number.isNaN(v) ? 0 : v;
    }
  }
  return out;
}

function buildPlane(
  grayNear: Float32Array,
  grayFar: Float32Array,
  w: number,
  h: number,
  subject: NormalizedPoint,
  scale: number,
  maxAbsShift: number,
): ShiftPlane {
  const scaledFar = buildScaledFar(grayFar, w, h, scale);
  const cx = subject.x * w;
  const cy = subject.y * h;
  const r = SUBJECT_EXCLUDE_RADIUS_FRAC * w;
  const r2 = r * r;
  const margin = maxAbsShift + 2;
  const tmp: number[] = [];
  for (let y = margin; y < h - margin; y += 1) {
    for (let x = margin; x < w - margin; x += 1) {
      const ddx = x - cx;
      const ddy = y - cy;
      if (ddx * ddx + ddy * ddy <= r2) continue;
      tmp.push(y * w + x);
    }
  }
  const indices = Int32Array.from(tmp);
  const near = new Float32Array(indices.length);
  let sumA = 0;
  let sumA2 = 0;
  for (let i = 0; i < indices.length; i += 1) {
    const a = grayNear[indices[i]];
    near[i] = a;
    sumA += a;
    sumA2 += a * a;
  }
  return { w, h, indices, near, scaledFar, sumA, sumA2, count: indices.length };
}

function nccOnPlane(plane: ShiftPlane, dx: number, dy: number): number {
  const n = plane.count;
  if (n < 8) return -1;
  const { w, indices, near, scaledFar, sumA, sumA2 } = plane;
  let sumB = 0;
  let sumB2 = 0;
  let sumAB = 0;
  const dxI = dx | 0;
  const dyI = dy | 0;
  const fractional = dx !== dxI || dy !== dyI;
  if (!fractional) {
    const off = dyI * w + dxI;
    for (let i = 0; i < n; i += 1) {
      const b = scaledFar[indices[i] - off];
      const a = near[i];
      sumB += b;
      sumB2 += b * b;
      sumAB += a * b;
    }
  } else {
    const h = plane.h;
    for (let i = 0; i < n; i += 1) {
      const idx = indices[i];
      const x = idx % w;
      const y = (idx / w) | 0;
      const sx = x - dx;
      const sy = y - dy;
      const x0 = sx | 0;
      const y0 = sy | 0;
      const x1 = x0 + 1 < w ? x0 + 1 : w - 1;
      const y1 = y0 + 1 < h ? y0 + 1 : h - 1;
      const tx = sx - x0;
      const ty = sy - y0;
      const v00 = scaledFar[y0 * w + x0];
      const v10 = scaledFar[y0 * w + x1];
      const v01 = scaledFar[y1 * w + x0];
      const v11 = scaledFar[y1 * w + x1];
      const b = v00 * (1 - tx) * (1 - ty) + v10 * tx * (1 - ty) + v01 * (1 - tx) * ty + v11 * tx * ty;
      const a = near[i];
      sumB += b;
      sumB2 += b * b;
      sumAB += a * b;
    }
  }
  const inv = 1 / n;
  const num = sumAB - sumA * sumB * inv;
  const denA = sumA2 - sumA * sumA * inv;
  const denB = sumB2 - sumB * sumB * inv;
  const denom = Math.sqrt(Math.max(0, denA) * Math.max(0, denB));
  if (denom < 1e-10) return -1;
  return num / denom;
}

function subpixelDelta(left: number, mid: number, right: number): number {
  const a = (left + right) / 2 - mid;
  if (a >= -1e-12) return 0;
  const b = (right - left) / 2;
  const delta = Math.max(-1, Math.min(1, -b / (2 * a)));
  return Math.round(delta / POST_SCALE_SUBPIXEL_STEP) * POST_SCALE_SUBPIXEL_STEP;
}

function searchInteger(
  plane: ShiftPlane,
  dx0: number,
  dy0: number,
  radius: number,
): { dx: number; dy: number; ncc: number } {
  let bestDx = dx0;
  let bestDy = dy0;
  let bestNcc = -2;
  for (let dy = dy0 - radius; dy <= dy0 + radius; dy += 1) {
    for (let dx = dx0 - radius; dx <= dx0 + radius; dx += 1) {
      const ncc = nccOnPlane(plane, dx, dy);
      if (ncc > bestNcc) {
        bestNcc = ncc;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }
  return { dx: bestDx, dy: bestDy, ncc: bestNcc };
}

export type PostScaleTranslationInput = {
  coarse: GrayScalePair;
  fine: GrayScalePair;
  subjectDisplay: NormalizedPoint;
  appliedScale: number;
  outputWidth: number;
  outputHeight: number;
  minGain?: number;
};

/** 粗（長辺80・±3）→ 精密（長辺160・±1）→ 0.25px 放物線。グレーは呼び出し側が用意する */
export function searchPostScaleTranslation(
  input: PostScaleTranslationInput,
): PostScaleTranslationProbe {
  const tAll = performance.now();
  const { coarse, fine, subjectDisplay, appliedScale, outputWidth, outputHeight } = input;
  const tCoarse = performance.now();
  const coarsePlane = buildPlane(
    coarse.grayNear,
    coarse.grayFar,
    coarse.w,
    coarse.h,
    subjectNorm(subjectDisplay, coarse.w, coarse.h),
    appliedScale,
    POST_SCALE_TRANS_RANGE_PX,
  );
  const coarseBest = searchInteger(coarsePlane, 0, 0, POST_SCALE_TRANS_RANGE_PX);
  const coarseMs = performance.now() - tCoarse;

  const tFine = performance.now();
  const mapX = fine.w / coarse.w;
  const mapY = fine.h / coarse.h;
  const baseDx = Math.round(coarseBest.dx * mapX);
  const baseDy = Math.round(coarseBest.dy * mapY);
  const maxAbs = Math.max(Math.abs(baseDx), Math.abs(baseDy)) + POST_SCALE_FINE_RADIUS_PX + 1;
  const finePlane = buildPlane(
    fine.grayNear,
    fine.grayFar,
    fine.w,
    fine.h,
    subjectNorm(subjectDisplay, fine.w, fine.h),
    appliedScale,
    maxAbs,
  );
  const fineInt = searchInteger(finePlane, baseDx, baseDy, POST_SCALE_FINE_RADIUS_PX);
  const dxDelta = subpixelDelta(
    nccOnPlane(finePlane, fineInt.dx - 1, fineInt.dy),
    fineInt.ncc,
    nccOnPlane(finePlane, fineInt.dx + 1, fineInt.dy),
  );
  const dyDelta = subpixelDelta(
    nccOnPlane(finePlane, fineInt.dx, fineInt.dy - 1),
    fineInt.ncc,
    nccOnPlane(finePlane, fineInt.dx, fineInt.dy + 1),
  );
  const bestDx = fineInt.dx + dxDelta;
  const bestDy = fineInt.dy + dyDelta;
  const nccAtScaleZeroShift = nccOnPlane(finePlane, 0, 0);
  const bestNcc = nccOnPlane(finePlane, bestDx, bestDy);
  const fineMs = performance.now() - tFine;
  const dxOutput = fine.w > 0 ? bestDx * (outputWidth / fine.w) : 0;
  const dyOutput = fine.h > 0 ? bestDy * (outputHeight / fine.h) : 0;
  const nccGain = bestNcc - nccAtScaleZeroShift;
  const decision = decideTranslationApply(
    dxOutput,
    dyOutput,
    nccAtScaleZeroShift,
    bestNcc,
    input.minGain ?? TRANSLATION_MIN_GAIN_DEFAULT,
  );

  return {
    analysisLongSide: Math.max(fine.w, fine.h),
    coarseLongSide: Math.max(coarse.w, coarse.h),
    translationRangePx: POST_SCALE_TRANS_RANGE_PX,
    translationStepPx: POST_SCALE_TRANS_STEP_PX,
    fineRadiusPx: POST_SCALE_FINE_RADIUS_PX,
    appliedScale,
    coarseDx: coarseBest.dx,
    coarseDy: coarseBest.dy,
    coarseMs,
    bestDx,
    bestDy,
    fineMs,
    dxOutput,
    dyOutput,
    outputWidth,
    outputHeight,
    nccAtScaleZeroShift,
    bestNcc,
    nccGain,
    ms: performance.now() - tAll,
    ...decision,
  };
}
