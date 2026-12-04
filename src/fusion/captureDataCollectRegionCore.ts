import type { SubjectCropRect } from '@/imaging/diagnosticSubjectCropCore';

export type CaptureCollectRegionId =
  | 'subject'
  | 'upperFace'
  | 'contour1'
  | 'contour2'
  | 'contour3'
  | 'diff1'
  | 'diff2';

export type CaptureCollectRegion = {
  id: CaptureCollectRegionId;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type CaptureCollectRegionFailure = {
  slot: string;
  reason: string;
};

export type ContourBandPickMode = 'near-subject' | 'mid-band-top';

export type ContourBandPickDiagnostics = {
  /** 被写体点からの R≥0.5（ブレンドNEAR側）連結成分の画素数 */
  subjectBlendNearPixels: number;
  /** 解析画像(長辺360フィット)に対する上記成分の面積比(%) */
  subjectBlendNearPercent: number;
  contourCandidateCells: number;
  contourPickMode: ContourBandPickMode;
  /** NEARが閾値未満などで混合帯上位方式へ切替したか */
  contourModeSwitched: boolean;
};

type BlockScore = {
  x: number;
  y: number;
  width: number;
  height: number;
  score: number;
};

export function rectsOverlap(a: SubjectCropRect, b: SubjectCropRect, minGap: number): boolean {
  const ax1 = a.x + a.width + minGap;
  const ay1 = a.y + a.height + minGap;
  const bx0 = b.x - minGap;
  const by0 = b.y - minGap;
  if (a.x > bx0 + b.width || b.x > ax1) return false;
  if (a.y > by0 + b.height || b.y > ay1) return false;
  return true;
}

function overlapsAny(candidate: SubjectCropRect, taken: SubjectCropRect[], minGap: number): boolean {
  return taken.some((t) => rectsOverlap(t, candidate, minGap));
}

function blockMidBandCountInBand(
  maskR: Float32Array,
  boundaryBand: Uint8Array,
  lowTex: Uint8Array,
  w: number,
  x0: number,
  y0: number,
  size: number,
  lo = 0.1,
  hi = 0.9,
): number {
  let count = 0;
  const x1 = Math.min(w, x0 + size);
  const y1 = Math.min(maskR.length / w, y0 + size);
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = y * w + x;
      if (!boundaryBand[i] || lowTex[i]) continue;
      const v = maskR[i]!;
      if (v >= lo && v <= hi) count += 1;
    }
  }
  return count;
}

function blockEligibleForContour(
  boundaryBand: Uint8Array,
  lowTex: Uint8Array,
  w: number,
  x0: number,
  y0: number,
  size: number,
): boolean {
  const x1 = Math.min(w, x0 + size);
  const y1 = Math.min(boundaryBand.length / w, y0 + size);
  let bandPx = 0;
  let lowPx = 0;
  let total = 0;
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = y * w + x;
      total += 1;
      if (boundaryBand[i]) bandPx += 1;
      if (lowTex[i]) lowPx += 1;
    }
  }
  if (bandPx < 1) return false;
  if (total > 0 && lowPx / total > 0.5) return false;
  return true;
}

function blockDiffSum(
  grayA: Float32Array,
  grayB: Float32Array,
  grayC: Float32Array,
  w: number,
  x0: number,
  y0: number,
  size: number,
): number {
  let s = 0;
  const x1 = Math.min(w, x0 + size);
  const y1 = Math.min(grayA.length / w, y0 + size);
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = y * w + x;
      s += Math.abs(grayA[i]! - grayB[i]!) + Math.abs(grayA[i]! - grayC[i]!);
    }
  }
  return s;
}

function rectFromBlock(
  scaled: SubjectCropRect,
  mapToFull: (r: SubjectCropRect) => SubjectCropRect,
  minCrop: number,
): SubjectCropRect {
  const full = mapToFull(scaled);
  const side = Math.max(minCrop, Math.max(full.width, full.height));
  const cx = full.x + full.width / 2;
  const cy = full.y + full.height / 2;
  return {
    x: Math.round(cx - side / 2),
    y: Math.round(cy - side / 2),
    width: side,
    height: side,
  };
}

const CONTOUR_LABELS = ['輪郭帯1', '輪郭帯2', '輪郭帯3'] as const;
const DIFF_LABELS = ['差分1', '差分2'] as const;
const CONTOUR_IDS: CaptureCollectRegionId[] = ['contour1', 'contour2', 'contour3'];
const DIFF_IDS: CaptureCollectRegionId[] = ['diff1', 'diff2'];

/** 被写体NEAR(R≥0.5)成分境界帯内で 0.1〜0.9 が多い格子を上位3（非重複） */
export function pickContourBandRegions(
  maskR: Float32Array,
  boundaryBand: Uint8Array,
  lowTex: Uint8Array,
  analysisW: number,
  analysisH: number,
  mapToFull: (r: SubjectCropRect) => SubjectCropRect,
  exclude: SubjectCropRect[],
  blockSize: number,
  stride: number,
  minCrop: number,
  subjectBlendNearPixels: number,
  analysisPixelCount: number,
  contourPickMode: ContourBandPickMode,
  contourModeSwitched: boolean,
): {
  regions: CaptureCollectRegion[];
  failures: CaptureCollectRegionFailure[];
  diagnostics: ContourBandPickDiagnostics;
} {
  const scores: BlockScore[] = [];
  for (let y = 0; y + blockSize <= analysisH; y += stride) {
    for (let x = 0; x + blockSize <= analysisW; x += stride) {
      if (!blockEligibleForContour(boundaryBand, lowTex, analysisW, x, y, blockSize)) continue;
      scores.push({
        x,
        y,
        width: blockSize,
        height: blockSize,
        score: blockMidBandCountInBand(maskR, boundaryBand, lowTex, analysisW, x, y, blockSize),
      });
    }
  }
  scores.sort((a, b) => b.score - a.score);
  const regions: CaptureCollectRegion[] = [];
  const failures: CaptureCollectRegionFailure[] = [];
  const taken = [...exclude];
  const minGap = 8;

  const failureReasonForUnpicked = (): string => {
    if (scores.length < 1) return '境界帯内の候補なし';
    let hi = 0;
    while (hi < scores.length && scores[hi]!.score >= 1) hi += 1;
    if (hi < 1) return '候補不足(score<1)';
    let anyFits = false;
    for (let i = 0; i < hi; i += 1) {
      const s = scores[i]!;
      const candidate = rectFromBlock(
        { x: s.x, y: s.y, width: s.width, height: s.height },
        mapToFull,
        minCrop,
      );
      if (!overlapsAny(candidate, taken, minGap)) {
        anyFits = true;
        break;
      }
    }
    return anyFits ? '候補不足(score<1)' : '他領域と重複';
  };

  for (let slot = 0; slot < 3; slot += 1) {
    const label = CONTOUR_LABELS[slot]!;
    const id = CONTOUR_IDS[slot]!;
    let picked: CaptureCollectRegion | null = null;
    for (const s of scores) {
      if (s.score < 1) break;
      const candidate = rectFromBlock(
        { x: s.x, y: s.y, width: s.width, height: s.height },
        mapToFull,
        minCrop,
      );
      if (overlapsAny(candidate, taken, minGap)) continue;
      picked = { id, label, ...candidate };
      taken.push(candidate);
      break;
    }
    if (picked) regions.push(picked);
    else failures.push({ slot: label, reason: failureReasonForUnpicked() });
  }
  return {
    regions,
    failures,
    diagnostics: {
      subjectBlendNearPixels,
      subjectBlendNearPercent:
        analysisPixelCount > 0 ? (subjectBlendNearPixels / analysisPixelCount) * 100 : 0,
      contourCandidateCells: scores.length,
      contourPickMode,
      contourModeSwitched,
    },
  };
}

/** 全OFF と他2列の差分合算（FAR比較と同格子）上位2 */
export function pickDiffRegionsOffVsOthers(
  grayOff: Float32Array,
  grayOtherA: Float32Array,
  grayOtherB: Float32Array,
  analysisW: number,
  analysisH: number,
  mapToFull: (r: SubjectCropRect) => SubjectCropRect,
  exclude: SubjectCropRect[],
  blockSize: number,
  stride: number,
  minCrop: number,
): { regions: CaptureCollectRegion[]; failures: CaptureCollectRegionFailure[] } {
  const scores: BlockScore[] = [];
  for (let y = 0; y + blockSize <= analysisH; y += stride) {
    for (let x = 0; x + blockSize <= analysisW; x += stride) {
      scores.push({
        x,
        y,
        width: blockSize,
        height: blockSize,
        score: blockDiffSum(grayOff, grayOtherA, grayOtherB, analysisW, x, y, blockSize),
      });
    }
  }
  scores.sort((a, b) => b.score - a.score);
  const regions: CaptureCollectRegion[] = [];
  const failures: CaptureCollectRegionFailure[] = [];
  const taken = [...exclude];
  const minGap = 8;
  for (let slot = 0; slot < 2; slot += 1) {
    const label = DIFF_LABELS[slot]!;
    const id = DIFF_IDS[slot]!;
    let picked: CaptureCollectRegion | null = null;
    for (const s of scores) {
      if (s.score <= 0) break;
      const candidate = rectFromBlock(
        { x: s.x, y: s.y, width: s.width, height: s.height },
        mapToFull,
        minCrop,
      );
      if (overlapsAny(candidate, taken, minGap)) continue;
      picked = { id, label, ...candidate };
      taken.push(candidate);
      break;
    }
    if (picked) regions.push(picked);
    else failures.push({ slot: label, reason: '候補不足または他領域と重複' });
  }
  return { regions, failures };
}