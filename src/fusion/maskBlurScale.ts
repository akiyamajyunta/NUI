import { fitLongSide } from '@/imaging/fitLongSide';
import type { FusionParams } from '@/types';

/**
 * 作業グリッドでのマスクぼかし半径（sigma として blurSingleChannel に渡す）。
 * maskBlurScaleByRes が ON のとき maskBlurRadius × (作業長辺 / 出力長辺)。
 */
export function effectiveMaskBlurRadius(
  params: FusionParams,
  outputWidth: number,
  outputHeight: number,
): number {
  const base = params.maskBlurRadius;
  if (base <= 0 || !params.maskBlurScaleByRes) return base;
  const work = fitLongSide(outputWidth, outputHeight, params.workLongSide);
  const workLong = Math.max(work.width, work.height);
  const outLong = Math.max(outputWidth, outputHeight);
  if (outLong <= 0) return base;
  return base * (workLong / outLong);
}