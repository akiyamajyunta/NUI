import type { SubjectCropRect } from '@/imaging/diagnosticSubjectCropCore';
import { farSampleAt } from '@/perf/alignScaleDiagnosticCore';

/** 外周帯の幅（10〜20px の中間）。プレビュー画素基準 */
export const RES_COMPARE_BAND_PX = 16;
export const RES_COMPARE_MIXED_LO = 0.2;
export const RES_COMPARE_MIXED_HI = 0.8;
export const RES_COMPARE_BLOCK = 32;
export const RES_COMPARE_STRIDE = 16;
export const RES_COMPARE_SHIFT_PX = 16;

export type MixedBandStats = {
  mixedPixels: number;
  bandPixels: number;
  mixedPercent: number;
};

export type ShiftNcc = {
  dx: number;
  dy: number;
  ncc: number;
};

export function clampCropRect(rect: SubjectCropRect, imgW: number, imgH: number): SubjectCropRect {
  let { x, y, width, height } = rect;
  width = Math.max(1, Math.min(Math.round(width), imgW));
  height = Math.max(1, Math.min(Math.round(height), imgH));
  x = Math.min(imgW - width, Math.max(0, Math.round(x)));
  y = Math.min(imgH - height, Math.max(0, Math.round(y)));
  return { x, y, width, height };
}

export function scaleCropRect(rect: SubjectCropRect, sx: number, sy: number): SubjectCropRect {
  return {
    x: rect.x * sx,
    y: rect.y * sy,
    width: Math.max(1, rect.width * sx),
    height: Math.max(1, rect.height * sy),
  };
}

export function mixedRatioOnBand(
  maskR: Float32Array,
  band: Uint8Array,
  lo = RES_COMPARE_MIXED_LO,
  hi = RES_COMPARE_MIXED_HI,
): MixedBandStats {
  let mixed = 0;
  let bandPx = 0;
  const n = Math.min(maskR.length, band.length);
  for (let i = 0; i < n; i += 1) {
    if (!band[i]) continue;
    bandPx += 1;
    const v = maskR[i]!;
    if (v >= lo && v <= hi) mixed += 1;
  }
  return {
    mixedPixels: mixed,
    bandPixels: bandPx,
    mixedPercent: bandPx > 0 ? (mixed / bandPx) * 100 : 0,
  };
}

/** 境界帯に重なる格子のうち、mixed 画素が多い順に非重複で count 個 */
export function pickTopMixedBoundaryBlocks(
  maskR: Float32Array,
  boundary: Uint8Array,
  w: number,
  h: number,
  block = RES_COMPARE_BLOCK,
  stride = RES_COMPARE_STRIDE,
  count = 3,
  lo = RES_COMPARE_MIXED_LO,
  hi = RES_COMPARE_MIXED_HI,
): SubjectCropRect[] {
  const scores: { x: number; y: number; score: number }[] = [];
  for (let y = 0; y + block <= h; y += stride) {
    for (let x = 0; x + block <= w; x += stride) {
      let onBand = false;
      let mixed = 0;
      for (let yy = y; yy < y + block; yy += 1) {
        for (let xx = x; xx < x + block; xx += 1) {
          const i = yy * w + xx;
          if (!boundary[i]) continue;
          onBand = true;
          const v = maskR[i]!;
          if (v >= lo && v <= hi) mixed += 1;
        }
      }
      if (onBand && mixed > 0) scores.push({ x, y, score: mixed });
    }
  }
  scores.sort((a, b) => b.score - a.score);
  const taken: SubjectCropRect[] = [];
  for (const s of scores) {
    const candidate = { x: s.x, y: s.y, width: block, height: block };
    const overlaps = taken.some(
      (t) =>
        candidate.x < t.x + t.width + 8 &&
        t.x < candidate.x + candidate.width + 8 &&
        candidate.y < t.y + t.height + 8 &&
        t.y < candidate.y + candidate.height + 8,
    );
    if (overlaps) continue;
    taken.push(candidate);
    if (taken.length >= count) break;
  }
  return taken;
}

function capPoints<T>(pts: T[], max: number): T[] {
  if (pts.length <= max) return pts;
  const step = Math.ceil(pts.length / max);
  const out: T[] = [];
  for (let i = 0; i < pts.length; i += step) out.push(pts[i]!);
  return out;
}

function nccOfSamples(a: number[], b: number[]): number {
  const n = a.length;
  if (n < 8) return -1;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < n; i += 1) {
    sumA += a[i]!;
    sumB += b[i]!;
  }
  const meanA = sumA / n;
  const meanB = sumB / n;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i += 1) {
    const da = a[i]! - meanA;
    const db = b[i]! - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const denom = Math.sqrt(denA * denB);
  if (denom < 1e-10) return -1;
  return num / denom;
}

/** grayB を dx,dy だけずらして grayA の帯と合わせる（整数探索） */
export function shiftNccOnBand(
  grayA: Float32Array,
  grayB: Float32Array,
  w: number,
  h: number,
  band: Uint8Array,
  maxShift = RES_COMPARE_SHIFT_PX,
): ShiftNcc {
  const pts: { x: number; y: number }[] = [];
  for (let y = maxShift; y < h - maxShift; y += 1) {
    for (let x = maxShift; x < w - maxShift; x += 1) {
      if (band[y * w + x]) pts.push({ x, y });
    }
  }
  const capped = capPoints(pts, 4000);
  let best: ShiftNcc = { dx: 0, dy: 0, ncc: -1 };
  for (let dy = -maxShift; dy <= maxShift; dy += 1) {
    for (let dx = -maxShift; dx <= maxShift; dx += 1) {
      const a: number[] = [];
      const b: number[] = [];
      for (const p of capped) {
        a.push(grayA[p.y * w + p.x]!);
        b.push(grayB[(p.y + dy) * w + (p.x + dx)]!);
      }
      const ncc = nccOfSamples(a, b);
      if (ncc > best.ncc) best = { dx, dy, ncc };
    }
  }
  return best;
}

/**
 * 適用済み scale と平行移動の上で、帯の中だけ FAR の追加ずれを探す。
 * 返す dx/dy は farSampleAt に渡す合計（適用分＋残差）。
 */
export function farShiftOnBand(
  grayNear: Float32Array,
  grayFar: Float32Array,
  w: number,
  h: number,
  band: Uint8Array,
  appliedScale: number,
  appliedDx: number,
  appliedDy: number,
  maxExtra = RES_COMPARE_SHIFT_PX,
): ShiftNcc & { extraDx: number; extraDy: number } {
  const pts: { x: number; y: number }[] = [];
  const step = 2;
  for (let y = 1; y < h - 1; y += step) {
    for (let x = 1; x < w - 1; x += step) {
      if (band[y * w + x]) pts.push({ x, y });
    }
  }
  const capped = capPoints(pts, 2500);
  let bestDx = appliedDx;
  let bestDy = appliedDy;
  let bestNcc = -1;
  for (let ey = -maxExtra; ey <= maxExtra; ey += 1) {
    for (let ex = -maxExtra; ex <= maxExtra; ex += 1) {
      const dx = appliedDx + ex;
      const dy = appliedDy + ey;
      const a: number[] = [];
      const b: number[] = [];
      for (const p of capped) {
        const sample = farSampleAt(grayFar, w, h, p.x, p.y, appliedScale, dx, dy);
        if (Number.isNaN(sample)) continue;
        a.push(grayNear[p.y * w + p.x]!);
        b.push(sample);
      }
      const ncc = nccOfSamples(a, b);
      if (ncc > bestNcc) {
        bestNcc = ncc;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }
  return {
    dx: bestDx,
    dy: bestDy,
    extraDx: bestDx - appliedDx,
    extraDy: bestDy - appliedDy,
    ncc: bestNcc,
  };
}

/** 正規化座標で bandA と同じ場所を dst 解像度の帯にする */
export function resampleBandNearest(
  band: Uint8Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): Uint8Array {
  const out = new Uint8Array(dstW * dstH);
  if (srcW < 1 || srcH < 1) return out;
  for (let y = 0; y < dstH; y += 1) {
    const sy = Math.min(srcH - 1, Math.round((y * srcH) / dstH));
    for (let x = 0; x < dstW; x += 1) {
      const sx = Math.min(srcW - 1, Math.round((x * srcW) / dstW));
      if (band[sy * srcW + sx]) out[y * dstW + x] = 1;
    }
  }
  return out;
}

export function formatResolutionCompareLines(input: {
  previewW: number;
  previewH: number;
  previewMaskW: number;
  previewMaskH: number;
  fullW: number;
  fullH: number;
  fullMaskW: number;
  fullMaskH: number;
  previewScale: number;
  previewDx: number;
  previewDy: number;
  previewTranslationApplied: boolean;
  fullScale: number;
  fullDx: number;
  fullDy: number;
  fullTranslationApplied: boolean;
  mixedPreview: MixedBandStats;
  mixedFull: MixedBandStats;
  fusedResidual: ShiftNcc;
  farPreview: ShiftNcc & { extraDx: number; extraDy: number };
  farFull: ShiftNcc & { extraDx: number; extraDy: number };
  boundaryBlocks: number;
  maskBlurScaleSigmaWork?: number | null;
  mixedFullMaskBlurScale?: MixedBandStats;
}): string[] {
  const p = input;
  const lines = [
    '【解像度比較 sharpFarAfterAlign=ON】',
    `プレビュー合成 ${p.previewW}x${p.previewH} マスク ${p.previewMaskW}x${p.previewMaskH}`,
    `フル合成 ${p.fullW}x${p.fullH} マスク ${p.fullMaskW}x${p.fullMaskH}`,
    `プレビュー適用 scale=${p.previewScale.toFixed(4)} dx=${p.previewDx.toFixed(2)} dy=${p.previewDy.toFixed(2)} 平行移動=${p.previewTranslationApplied ? 'あり' : 'なし'}`,
    `フル適用 scale=${p.fullScale.toFixed(4)} dx=${p.fullDx.toFixed(2)} dy=${p.fullDy.toFixed(2)} 平行移動=${p.fullTranslationApplied ? 'あり' : 'なし'}`,
    `外周mixed プレビュー=${p.mixedPreview.mixedPercent.toFixed(1)}%(${p.mixedPreview.mixedPixels}/${p.mixedPreview.bandPixels}) フル=${p.mixedFull.mixedPercent.toFixed(1)}%(${p.mixedFull.mixedPixels}/${p.mixedFull.bandPixels}) 帯=${RES_COMPARE_BAND_PX}px`,
    `フルをプレビューへ縮小した残差 dx=${p.fusedResidual.dx} dy=${p.fusedResidual.dy} NCC=${p.fusedResidual.ncc.toFixed(3)} 帯=${RES_COMPARE_BAND_PX}px`,
    `FAR対NEAR プレビュー 合計dx=${p.farPreview.dx.toFixed(2)} dy=${p.farPreview.dy.toFixed(2)} 残差dx=${p.farPreview.extraDx.toFixed(2)} dy=${p.farPreview.extraDy.toFixed(2)} NCC=${p.farPreview.ncc.toFixed(3)}`,
    `FAR対NEAR フル 合計dx=${p.farFull.dx.toFixed(2)} dy=${p.farFull.dy.toFixed(2)} 残差dx=${p.farFull.extraDx.toFixed(2)} dy=${p.farFull.extraDy.toFixed(2)} NCC=${p.farFull.ncc.toFixed(3)}`,
    `外周mixed格子=${p.boundaryBlocks}`,
  ];
  if (p.maskBlurScaleSigmaWork != null && p.mixedFullMaskBlurScale) {
    const m = p.mixedFullMaskBlurScale;
    lines.push(
      `maskBlurScaleByRes=ON フル sigma_work=${p.maskBlurScaleSigmaWork.toFixed(4)} 外周mixed=${m.mixedPercent.toFixed(1)}%(${m.mixedPixels}/${m.bandPixels})`,
    );
  }
  return lines;
}
