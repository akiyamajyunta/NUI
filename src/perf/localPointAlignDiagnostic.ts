import { DISPLAY_BUFFER, displayNormalizedToBufferPixel } from '@/imaging/displayPoint';
import { fitLongSide } from '@/imaging/fitLongSide';
import { loadImage } from '@/imaging/loadImage';
import { readGrayFromSkImage } from '@/imaging/imagePixels';
import {
  boxBlurGray,
  farSampleAt,
  SCALE_DIAG_BLUR_RADIUS_PX,
} from '@/perf/alignScaleDiagnosticCore';
import type {
  LocalPointAlignDiagnostic,
  LocalPointAlignSample,
} from '@/perf/localPointAlignDiag';
import { pickSubjectLocalResidualUsingWideWhenStuck } from '@/perf/subjectLocalResidualPick';
import type { FusionResult, NormalizedPoint } from '@/types';

export type { LocalPointAlignDiagnostic, LocalPointAlignSample } from '@/perf/localPointAlignDiag';
export {
  formatLocalPointAlignShortLine,
  formatLocalPointAlignTextLines,
} from '@/perf/localPointAlignDiag';

import {
  LOCAL_ALIGN_SEARCH_RANGE_PX,
  LOCAL_ALIGN_SEARCH_RANGE_WIDE_PX,
  LOCAL_ALIGN_WINDOW_PX,
} from '@/perf/localPointAlignDiag';
export {
  LOCAL_ALIGN_SEARCH_RANGE_PX,
  LOCAL_ALIGN_SEARCH_RANGE_WIDE_PX,
  LOCAL_ALIGN_WINDOW_PX,
} from '@/perf/localPointAlignDiag';

/** 窓内の画素サンプリング間隔（診断用・速度優先。値は従来と同符号・同座標） */
const NCC_STRIDE = 2;
const YIELD_EVERY_SHIFTS = 6;

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function pointWindowPx(
  w: number,
  h: number,
  point: NormalizedPoint,
  sizePx: number,
): { x0: number; y0: number; x1: number; y1: number } {
  const half = Math.floor(sizePx / 2);
  const mapped = displayNormalizedToBufferPixel(point, w, h, DISPLAY_BUFFER);
  const cx = Math.floor(mapped.x);
  const cy = Math.floor(mapped.y);
  const x0 = Math.max(1, cx - half);
  const y0 = Math.max(1, cy - half);
  const x1 = Math.min(w - 1, x0 + sizePx);
  const y1 = Math.min(h - 1, y0 + sizePx);
  return { x0, y0, x1, y1 };
}

function nccInWindow(
  grayNear: Float32Array,
  grayFar: Float32Array,
  w: number,
  h: number,
  win: { x0: number; y0: number; x1: number; y1: number },
  scale: number,
  dx: number,
  dy: number,
): number {
  let sumA = 0;
  let sumB = 0;
  let count = 0;
  for (let y = win.y0; y < win.y1; y += NCC_STRIDE) {
    for (let x = win.x0; x < win.x1; x += NCC_STRIDE) {
      const b = farSampleAt(grayFar, w, h, x, y, scale, dx, dy);
      if (Number.isNaN(b)) continue;
      sumA += grayNear[y * w + x];
      sumB += b;
      count += 1;
    }
  }
  if (count < 16) return -1;
  const meanA = sumA / count;
  const meanB = sumB / count;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let y = win.y0; y < win.y1; y += NCC_STRIDE) {
    for (let x = win.x0; x < win.x1; x += NCC_STRIDE) {
      const b = farSampleAt(grayFar, w, h, x, y, scale, dx, dy);
      if (Number.isNaN(b)) continue;
      const a = grayNear[y * w + x];
      const da = a - meanA;
      const db = b - meanB;
      num += da * db;
      denA += da * da;
      denB += db * db;
    }
  }
  const denom = Math.sqrt(denA * denB);
  if (denom < 1e-10) return -1;
  return num / denom;
}

async function searchLocalResidual(
  grayNear: Float32Array,
  grayFar: Float32Array,
  w: number,
  h: number,
  point: NormalizedPoint,
  scale: number,
  globalDx: number,
  globalDy: number,
  searchRangePx: number,
): Promise<LocalPointAlignSample> {
  const win = pointWindowPx(w, h, point, LOCAL_ALIGN_WINDOW_PX);
  let best = { dx: 0, dy: 0, ncc: -1, stuckX: false, stuckY: false };
  let shifts = 0;
  for (let rdx = -searchRangePx; rdx <= searchRangePx; rdx += 1) {
    for (let rdy = -searchRangePx; rdy <= searchRangePx; rdy += 1) {
      const ncc = nccInWindow(
        grayNear,
        grayFar,
        w,
        h,
        win,
        scale,
        globalDx + rdx,
        globalDy + rdy,
      );
      if (ncc > best.ncc) {
        best = { dx: rdx, dy: rdy, ncc, stuckX: false, stuckY: false };
      }
      shifts += 1;
      if (shifts % YIELD_EVERY_SHIFTS === 0) await yieldToUi();
    }
  }
  if (best.ncc < 0) {
    best.ncc = nccInWindow(grayNear, grayFar, w, h, win, scale, globalDx, globalDy);
  }
  return {
    ...best,
    stuckX: Math.abs(best.dx) >= searchRangePx,
    stuckY: Math.abs(best.dy) >= searchRangePx,
  };
}

type GrayPairPrepared = {
  grayNear: Float32Array;
  grayFar: Float32Array;
  w: number;
  h: number;
  appliedScale: number;
  globalDx: number;
  globalDy: number;
};

async function prepareGrayPair(
  nearUri: string,
  farUri: string,
  result: FusionResult,
): Promise<GrayPairPrepared | null> {
  const [nearLoaded, farLoaded] = await Promise.all([loadImage(nearUri), loadImage(farUri)]);
  const longSide = Math.max(result.width, result.height);
  const { width: w, height: h } = fitLongSide(nearLoaded.width, nearLoaded.height, longSide);
  let grayNear = readGrayFromSkImage(nearLoaded.image, longSide);
  let grayFar = readGrayFromSkImage(farLoaded.image, longSide);
  grayNear = boxBlurGray(grayNear, w, h, SCALE_DIAG_BLUR_RADIUS_PX);
  grayFar = boxBlurGray(grayFar, w, h, SCALE_DIAG_BLUR_RADIUS_PX);
  const appliedScale = result.scaleCorrection?.appliedScale ?? 1;
  const post = result.postScaleTranslation;
  return {
    grayNear,
    grayFar,
    w,
    h,
    appliedScale,
    globalDx: post?.applied ? post.appliedDx : 0,
    globalDy: post?.applied ? post.appliedDy : 0,
  };
}

/** 結果画面スイッチ用: ±8＋広±16。±8端張り付き時のみ広残差 */
export async function measureSubjectLocalResidualWide16Preview(
  nearUri: string,
  farUri: string,
  subjectPoint: NormalizedPoint,
  result: FusionResult,
): Promise<{ dx: number; dy: number; previewW: number; previewH: number; usedWide: boolean } | null> {
  try {
    const prep = await prepareGrayPair(nearUri, farUri, result);
    if (!prep) return null;
    const subject = await searchLocalResidual(
      prep.grayNear,
      prep.grayFar,
      prep.w,
      prep.h,
      subjectPoint,
      prep.appliedScale,
      prep.globalDx,
      prep.globalDy,
      LOCAL_ALIGN_SEARCH_RANGE_PX,
    );
    const subjectWide = await searchLocalResidual(
      prep.grayNear,
      prep.grayFar,
      prep.w,
      prep.h,
      subjectPoint,
      prep.appliedScale,
      prep.globalDx,
      prep.globalDy,
      LOCAL_ALIGN_SEARCH_RANGE_WIDE_PX,
    );
    const pick = pickSubjectLocalResidualUsingWideWhenStuck(subject, subjectWide);
    return {
      dx: pick.dx,
      dy: pick.dy,
      previewW: prep.w,
      previewH: prep.h,
      usedWide: pick.usedWide,
    };
  } catch {
    return null;
  }
}

/** 結果画面スイッチ用: 被写体点のみ ±8（背景・広探索なし） */
export async function measureSubjectLocalResidualOnly(
  nearUri: string,
  farUri: string,
  subjectPoint: NormalizedPoint,
  result: FusionResult,
): Promise<{ dx: number; dy: number; previewW: number; previewH: number } | null> {
  try {
    const prep = await prepareGrayPair(nearUri, farUri, result);
    if (!prep) return null;
    const subject = await searchLocalResidual(
      prep.grayNear,
      prep.grayFar,
      prep.w,
      prep.h,
      subjectPoint,
      prep.appliedScale,
      prep.globalDx,
      prep.globalDy,
      LOCAL_ALIGN_SEARCH_RANGE_PX,
    );
    return { dx: subject.dx, dy: subject.dy, previewW: prep.w, previewH: prep.h };
  } catch {
    return null;
  }
}

export async function measureLocalPointAlignDiagnostic(
  nearUri: string,
  farUri: string,
  subjectPoint: NormalizedPoint,
  backgroundPoint: NormalizedPoint,
  result: FusionResult,
): Promise<LocalPointAlignDiagnostic | null> {
  try {
    const prep = await prepareGrayPair(nearUri, farUri, result);
    if (!prep) return null;
    const { grayNear, grayFar, w, h, appliedScale, globalDx, globalDy } = prep;
    const subject = await searchLocalResidual(
      grayNear,
      grayFar,
      w,
      h,
      subjectPoint,
      appliedScale,
      globalDx,
      globalDy,
      LOCAL_ALIGN_SEARCH_RANGE_PX,
    );
    const background = await searchLocalResidual(
      grayNear,
      grayFar,
      w,
      h,
      backgroundPoint,
      appliedScale,
      globalDx,
      globalDy,
      LOCAL_ALIGN_SEARCH_RANGE_PX,
    );
    const subjectWide = await searchLocalResidual(
      grayNear,
      grayFar,
      w,
      h,
      subjectPoint,
      appliedScale,
      globalDx,
      globalDy,
      LOCAL_ALIGN_SEARCH_RANGE_WIDE_PX,
    );
    const backgroundWide = await searchLocalResidual(
      grayNear,
      grayFar,
      w,
      h,
      backgroundPoint,
      appliedScale,
      globalDx,
      globalDy,
      LOCAL_ALIGN_SEARCH_RANGE_WIDE_PX,
    );
    return {
      windowPx: LOCAL_ALIGN_WINDOW_PX,
      analysisLongSide: Math.max(w, h),
      previewW: w,
      previewH: h,
      searchRangePx: LOCAL_ALIGN_SEARCH_RANGE_PX,
      searchRangeWidePx: LOCAL_ALIGN_SEARCH_RANGE_WIDE_PX,
      appliedScale,
      globalDx,
      globalDy,
      subject,
      background,
      subjectWide,
      backgroundWide,
    };
  } catch {
    return null;
  }
}
