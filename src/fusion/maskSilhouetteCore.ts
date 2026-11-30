import { fitLongSide } from '@/imaging/fitLongSide';
import {
  boxBlurFloatSeparable,
  closeBinSeparable,
  dilateBinSeparable,
  erodeBinSeparable,
} from '@/fusion/maskSilhouetteMorph';
import type { FusionParams, MaskSilhouetteStageMs, NormalizedPoint } from '@/types';

export const MASK_SILHOUETTE_LONG_SIDE = 256;
export const MASK_SILHOUETTE_BIN_THRESHOLD = 0.5;
const EDGE_PRESERVE_PX = 2;
const SIL_SOFT_BLUR_RADIUS = 2;

export type MaskSilhouetteStats = {
  addedRatio: number;
  regionRatio: number;
  lowW: number;
  lowH: number;
  stages: MaskSilhouetteStageMs;
};

function emptyStages(): MaskSilhouetteStageMs {
  return { down: 0, bin: 0, cc: 0, close: 0, hole: 0, shrink: 0, blur: 0, merge: 0 };
}

function downsampleMaskGrayFast(
  maskBytes: Uint8Array,
  w: number,
  h: number,
  tw: number,
  th: number,
): Float32Array {
  const out = new Float32Array(tw * th);
  for (let y = 0; y < th; y += 1) {
    const sy = Math.min(h - 1, Math.floor((y + 0.5) * h / th - 0.5));
    const row = sy * w * 4;
    for (let x = 0; x < tw; x += 1) {
      const sx = Math.min(w - 1, Math.floor((x + 0.5) * w / tw - 0.5));
      out[y * tw + x] = maskBytes[row + sx * 4] / 255;
    }
  }
  return out;
}

function fillHolesBin(bin: Uint8Array, w: number, h: number): Uint8Array {
  const outside = new Uint8Array(w * h);
  const q: number[] = [];
  const tryPush = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (bin[i] === 1 || outside[i]) return;
    outside[i] = 1;
    q.push(i);
  };
  for (let x = 0; x < w; x += 1) {
    tryPush(x, 0);
    tryPush(x, h - 1);
  }
  for (let y = 0; y < h; y += 1) {
    tryPush(0, y);
    tryPush(w - 1, y);
  }
  let head = 0;
  while (head < q.length) {
    const idx = q[head];
    head += 1;
    const x = idx % w;
    const y = (idx - x) / w;
    tryPush(x - 1, y);
    tryPush(x + 1, y);
    tryPush(x, y - 1);
    tryPush(x, y + 1);
  }
  const out = new Uint8Array(bin);
  for (let i = 0; i < w * h; i += 1) {
    if (bin[i] === 0 && outside[i] === 0) out[i] = 1;
  }
  return out;
}

function labelComponents(bin: Uint8Array, w: number, h: number): Int32Array {
  const labels = new Int32Array(w * h);
  let next = 1;
  const parent: number[] = [0];
  const find = (x: number): number => {
    if (parent[x] !== x) parent[x] = find(parent[x]);
    return parent[x];
  };
  const unite = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (bin[y * w + x] === 0) continue;
      const left = x > 0 ? labels[y * w + (x - 1)] : 0;
      const up = y > 0 ? labels[(y - 1) * w + x] : 0;
      if (left === 0 && up === 0) {
        labels[y * w + x] = next;
        parent.push(next);
        next += 1;
      } else if (left !== 0 && up === 0) {
        labels[y * w + x] = left;
      } else if (left === 0 && up !== 0) {
        labels[y * w + x] = up;
      } else {
        labels[y * w + x] = Math.min(left, up);
        unite(left, up);
      }
    }
  }
  for (let i = 0; i < w * h; i += 1) {
    if (labels[i] > 0) labels[i] = find(labels[i]);
  }
  return labels;
}

function keepComponentsNearSubject(
  bin: Uint8Array,
  labels: Int32Array,
  w: number,
  h: number,
  sx: number,
  sy: number,
  maxRadiusPx: number,
): Uint8Array {
  const r2 = maxRadiusPx * maxRadiusPx;
  const rootKeep = new Set<number>();
  const centerLabel = labels[sy * w + sx];
  if (centerLabel > 0) rootKeep.add(centerLabel);
  const xMin = Math.max(0, sx - maxRadiusPx);
  const xMax = Math.min(w - 1, sx + maxRadiusPx);
  const yMin = Math.max(0, sy - maxRadiusPx);
  const yMax = Math.min(h - 1, sy + maxRadiusPx);
  for (let y = yMin; y <= yMax; y += 1) {
    for (let x = xMin; x <= xMax; x += 1) {
      const lab = labels[y * w + x];
      if (lab <= 0) continue;
      const dx = x - sx;
      const dy = y - sy;
      if (dx * dx + dy * dy <= r2) rootKeep.add(lab);
    }
  }
  if (rootKeep.size === 0) {
    let best = -1;
    let bestD2 = r2 + 1;
    for (let y = yMin; y <= yMax; y += 1) {
      for (let x = xMin; x <= xMax; x += 1) {
        if (bin[y * w + x] === 0) continue;
        const dx = x - sx;
        const dy = y - sy;
        const d2 = dx * dx + dy * dy;
        if (d2 <= r2 && d2 < bestD2) {
          bestD2 = d2;
          best = labels[y * w + x];
        }
      }
    }
    if (best > 0) rootKeep.add(best);
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    const lab = labels[i];
    if (lab > 0 && rootKeep.has(lab)) out[i] = 1;
  }
  return out;
}

function upsampleBilinear(src: Float32Array, sw: number, sh: number, dw: number, dh: number): Float32Array {
  const out = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y += 1) {
    const fy = ((y + 0.5) * sh) / dh - 0.5;
    const y0 = Math.max(0, Math.floor(fy));
    const y1 = Math.min(sh - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < dw; x += 1) {
      const fx = ((x + 0.5) * sw) / dw - 0.5;
      const x0 = Math.max(0, Math.floor(fx));
      const x1 = Math.min(sw - 1, x0 + 1);
      const tx = fx - x0;
      const v00 = src[y0 * sw + x0];
      const v10 = src[y0 * sw + x1];
      const v01 = src[y1 * sw + x0];
      const v11 = src[y1 * sw + x1];
      out[y * dw + x] = (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
    }
  }
  return out;
}

function upsampleNearestU8(src: Uint8Array, sw: number, sh: number, dw: number, dh: number): Uint8Array {
  const out = new Uint8Array(dw * dh);
  for (let y = 0; y < dh; y += 1) {
    const sy = Math.min(sh - 1, Math.max(0, Math.floor((y + 0.5) * sh / dh - 0.5)));
    for (let x = 0; x < dw; x += 1) {
      const sx = Math.min(sw - 1, Math.max(0, Math.floor((x + 0.5) * sw / dw - 0.5)));
      out[y * dw + x] = src[sy * sw + sx];
    }
  }
  return out;
}

function origEdgeRingLow(origBin: Uint8Array, lw: number, lh: number, ringPx: number): Uint8Array {
  const dilated = dilateBinSeparable(origBin, lw, lh, ringPx);
  const eroded = erodeBinSeparable(origBin, lw, lh, Math.max(1, ringPx - 1));
  const ring = new Uint8Array(lw * lh);
  for (let i = 0; i < lw * lh; i += 1) {
    ring[i] = dilated[i] === 1 && eroded[i] === 0 ? 1 : 0;
  }
  return ring;
}

export type SilhouetteParams = Pick<
  FusionParams,
  'maskOverrideMaxRadiusPx' | 'maskSilhouetteCloseRadius' | 'maskSilhouetteShrinkPx'
>;

export function runSilhouetteLowResPipeline(
  maskBytes: Uint8Array,
  workW: number,
  workH: number,
  subjectPoint: NormalizedPoint,
  params: SilhouetteParams,
): {
  softLow: Float32Array;
  origBinLow: Uint8Array;
  lowW: number;
  lowH: number;
  regionRatio: number;
  stages: MaskSilhouetteStageMs;
} {
  const stages = emptyStages();
  const low = fitLongSide(workW, workH, MASK_SILHOUETTE_LONG_SIDE);
  const lowW = low.width;
  const lowH = low.height;

  let t = performance.now();
  const lowGray = downsampleMaskGrayFast(maskBytes, workW, workH, lowW, lowH);
  stages.down = performance.now() - t;

  t = performance.now();
  const bin = new Uint8Array(lowW * lowH);
  for (let i = 0; i < lowW * lowH; i += 1) {
    bin[i] = lowGray[i] >= MASK_SILHOUETTE_BIN_THRESHOLD ? 1 : 0;
  }
  stages.bin = performance.now() - t;

  const sx = Math.min(lowW - 1, Math.max(0, Math.floor(subjectPoint.x * lowW)));
  const sy = Math.min(lowH - 1, Math.max(0, Math.floor(subjectPoint.y * lowH)));
  const scale = MASK_SILHOUETTE_LONG_SIDE / Math.max(workW, workH);
  const maxR = Math.max(4, Math.round(params.maskOverrideMaxRadiusPx * scale));

  t = performance.now();
  const labels = labelComponents(bin, lowW, lowH);
  let region = keepComponentsNearSubject(bin, labels, lowW, lowH, sx, sy, maxR);
  stages.cc = performance.now() - t;

  t = performance.now();
  const closeR = Math.max(0, Math.round(params.maskSilhouetteCloseRadius));
  if (closeR > 0) region = closeBinSeparable(region, lowW, lowH, closeR);
  stages.close = performance.now() - t;

  t = performance.now();
  region = fillHolesBin(region, lowW, lowH);
  stages.hole = performance.now() - t;

  t = performance.now();
  const shrink = Math.max(0, Math.round(params.maskSilhouetteShrinkPx));
  if (shrink > 0) region = erodeBinSeparable(region, lowW, lowH, shrink);
  stages.shrink = performance.now() - t;

  t = performance.now();
  const softBase = new Float32Array(lowW * lowH);
  for (let i = 0; i < lowW * lowH; i += 1) softBase[i] = region[i];
  const softLow = boxBlurFloatSeparable(softBase, lowW, lowH, SIL_SOFT_BLUR_RADIUS);
  stages.blur = performance.now() - t;

  let regionCount = 0;
  for (let i = 0; i < lowW * lowH; i += 1) {
    if (region[i] > 0) regionCount += 1;
  }
  return {
    softLow,
    origBinLow: new Uint8Array(bin),
    lowW,
    lowH,
    regionRatio: regionCount / (lowW * lowH),
    stages,
  };
}

export function applySilhouetteInteriorToMask(
  maskBytes: Uint8Array,
  w: number,
  h: number,
  subjectPoint: NormalizedPoint,
  params: SilhouetteParams,
): { bytes: Uint8Array; stats: MaskSilhouetteStats } {
  const { softLow, origBinLow, lowW, lowH, regionRatio, stages } = runSilhouetteLowResPipeline(
    maskBytes,
    w,
    h,
    subjectPoint,
    params,
  );

  let t = performance.now();
  const ringPxLow = Math.max(1, Math.round((EDGE_PRESERVE_PX * lowW) / w));
  const edgeLow = origEdgeRingLow(origBinLow, lowW, lowH, ringPxLow);
  const edgeFull = upsampleNearestU8(edgeLow, lowW, lowH, w, h);
  const silFull = upsampleBilinear(softLow, lowW, lowH, w, h);

  const out = new Uint8Array(maskBytes);
  let added = 0;
  for (let i = 0; i < w * h; i += 1) {
    const orig = maskBytes[i * 4] / 255;
    let merged = Math.max(orig, silFull[i]);
    if (edgeFull[i] === 1) merged = orig;
    const v = Math.round(Math.min(1, merged) * 255);
    const o = i * 4;
    out[o] = v;
    out[o + 1] = v;
    out[o + 2] = v;
    out[o + 3] = maskBytes[o + 3];
    if (merged - orig > 0.02) added += 1;
  }
  stages.merge = performance.now() - t;

  return {
    bytes: out,
    stats: {
      addedRatio: added / (w * h),
      regionRatio,
      lowW,
      lowH,
      stages,
    },
  };
}

export function silhouetteRegionToRgba(softFull: Float32Array, w: number, h: number): Uint8Array {
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    const v = softFull[i] >= MASK_SILHOUETTE_BIN_THRESHOLD ? 255 : 0;
    const o = i * 4;
    rgba[o] = v;
    rgba[o + 1] = v;
    rgba[o + 2] = v;
    rgba[o + 3] = 255;
  }
  return rgba;
}

export function computeSilhouetteRegionFull(
  maskBytes: Uint8Array,
  w: number,
  h: number,
  subjectPoint: NormalizedPoint,
  params: SilhouetteParams,
): { rgba: Uint8Array; stats: MaskSilhouetteStats } {
  const { softLow, lowW, lowH, regionRatio, stages } = runSilhouetteLowResPipeline(
    maskBytes,
    w,
    h,
    subjectPoint,
    params,
  );
  const silFull = upsampleBilinear(softLow, lowW, lowH, w, h);
  let added = 0;
  for (let i = 0; i < w * h; i += 1) {
    const orig = maskBytes[i * 4] / 255;
    if (silFull[i] - orig > 0.02) added += 1;
  }
  return {
    rgba: silhouetteRegionToRgba(silFull, w, h),
    stats: {
      addedRatio: added / (w * h),
      regionRatio,
      lowW,
      lowH,
      stages: { ...stages, merge: 0 },
    },
  };
}

/** @deprecated テスト互換 */
export function buildSilhouetteSoftLowRes(
  lowGray: Float32Array,
  lowW: number,
  lowH: number,
  subjectPoint: NormalizedPoint,
  params: SilhouetteParams,
  workW: number,
  workH: number,
): { soft: Float32Array; regionRatio: number } {
  const maskBytes = new Uint8Array(workW * workH * 4);
  for (let y = 0; y < workH; y += 1) {
    for (let x = 0; x < workW; x += 1) {
      const g = lowW === workW && lowH === workH ? lowGray[y * workW + x] : 0;
      const v = Math.round(g * 255);
      const o = (y * workW + x) * 4;
      maskBytes[o] = v;
      maskBytes[o + 1] = v;
      maskBytes[o + 2] = v;
      maskBytes[o + 3] = 255;
    }
  }
  if (lowW !== workW || lowH !== workH) {
    throw new Error('buildSilhouetteSoftLowRes は作業解像度と同サイズのみ');
  }
  const { softLow, regionRatio } = runSilhouetteLowResPipeline(maskBytes, workW, workH, subjectPoint, params);
  return { soft: softLow, regionRatio };
}