import type { NormalizedPoint } from '@/types';

/** 被写体点中心の切り出し（マスク bbox 不可時のフォールバック・診断専用） */
export const SUBJECT_CROP_LONG_SIDE = 420;

/** 被写体連結成分のしきい値（R チャネル 0〜1・診断切り出し専用） */
export const SUBJECT_MASK_COMPONENT_THRESHOLD = 0.9;

/** 被写体点からの BFS／成分探索の最大半径（短辺に対する比） */
export const SUBJECT_MASK_LOCAL_HALF_SPAN_FRAC = 0.55;

const SUBJECT_MASK_LOCAL_HALF_SPAN_MIN_PX = 48;

/** 外接矩形の各辺余白（bbox サイズに対する比率） */
export const SUBJECT_MASK_BBOX_PADDING_FRAC = 0.14;

/** 余白の最小 px（耳の外側など） */
export const SUBJECT_MASK_BBOX_MIN_PAD_PX = 32;

export type SubjectCropRect = { x: number; y: number; width: number; height: number };

export type SubjectCropFromMaskMode = 'マスク矩形' | '点中心';

function maskAlpha01(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
): number {
  return rgba[(y * width + x) * 4]! / 255;
}

function isSubjectPixel(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  threshold: number,
): boolean {
  return maskAlpha01(rgba, width, x, y) >= threshold;
}

function clampPixelCoord(v: number, max: number): number {
  return Math.min(max, Math.max(0, Math.round(v)));
}

type LocalPixelBounds = { x0: number; x1: number; y0: number; y1: number };

function subjectLocalPixelBounds(width: number, height: number, point: NormalizedPoint): LocalPixelBounds {
  const cx = clampPixelCoord(point.x * (width - 1), width - 1);
  const cy = clampPixelCoord(point.y * (height - 1), height - 1);
  const half = Math.max(
    SUBJECT_MASK_LOCAL_HALF_SPAN_MIN_PX,
    Math.round(Math.min(width, height) * SUBJECT_MASK_LOCAL_HALF_SPAN_FRAC),
  );
  return {
    x0: Math.max(0, cx - half),
    x1: Math.min(width - 1, cx + half),
    y0: Math.max(0, cy - half),
    y1: Math.min(height - 1, cy + half),
  };
}

function inLocalBounds(x: number, y: number, b: LocalPixelBounds): boolean {
  return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
}

/** 被写体点の近傍だけを 4 近傍 BFS し、最寄りの R≥しきい値を返す */
export function findNearestSubjectSeedPixel(
  width: number,
  height: number,
  rgba: Uint8Array | Uint8ClampedArray,
  point: NormalizedPoint,
  threshold = SUBJECT_MASK_COMPONENT_THRESHOLD,
): { x: number; y: number } | null {
  if (width < 1 || height < 1) return null;
  const local = subjectLocalPixelBounds(width, height, point);
  const sx = clampPixelCoord(point.x * (width - 1), width - 1);
  const sy = clampPixelCoord(point.y * (height - 1), height - 1);
  if (isSubjectPixel(rgba, width, sx, sy, threshold)) {
    return { x: sx, y: sy };
  }
  const seen = new Uint8Array(width * height);
  const q: number[] = [sy * width + sx];
  seen[q[0]!] = 1;
  let head = 0;
  while (head < q.length) {
    const idx = q[head]!;
    head += 1;
    const x = idx % width;
    const y = (idx - x) / width;
    if (isSubjectPixel(rgba, width, x, y, threshold)) {
      return { x, y };
    }
    const tryPush = (nx: number, ny: number) => {
      if (!inLocalBounds(nx, ny, local)) return;
      const ni = ny * width + nx;
      if (seen[ni]) return;
      seen[ni] = 1;
      q.push(ni);
    };
    tryPush(x - 1, y);
    tryPush(x + 1, y);
    tryPush(x, y - 1);
    tryPush(x, y + 1);
  }
  return null;
}

/** 被写体点近傍内の連結成分（R≥しきい値・4 近傍）のタイト bbox */
export function computeMaskSubjectComponentBBox(
  width: number,
  height: number,
  rgba: Uint8Array | Uint8ClampedArray,
  seedX: number,
  seedY: number,
  point: NormalizedPoint,
  threshold = SUBJECT_MASK_COMPONENT_THRESHOLD,
): SubjectCropRect | null {
  const comp = floodMaskSubjectComponentBits(width, height, rgba, seedX, seedY, point, threshold);
  if (!comp) return null;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let any = false;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!comp[y * width + x]) continue;
      any = true;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (!any) return null;
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

function floodMaskSubjectComponentBits(
  width: number,
  height: number,
  rgba: Uint8Array | Uint8ClampedArray,
  seedX: number,
  seedY: number,
  point: NormalizedPoint,
  threshold: number,
): Uint8Array | null {
  const local = subjectLocalPixelBounds(width, height, point);
  if (!inLocalBounds(seedX, seedY, local) || !isSubjectPixel(rgba, width, seedX, seedY, threshold)) {
    return null;
  }
  const comp = new Uint8Array(width * height);
  const seen = new Uint8Array(width * height);
  const q: number[] = [seedY * width + seedX];
  seen[q[0]!] = 1;
  comp[q[0]!] = 1;
  let head = 0;
  while (head < q.length) {
    const idx = q[head]!;
    head += 1;
    const x = idx % width;
    const y = (idx - x) / width;
    const tryPush = (nx: number, ny: number) => {
      if (!inLocalBounds(nx, ny, local)) return;
      const ni = ny * width + nx;
      if (seen[ni]) return;
      if (!isSubjectPixel(rgba, width, nx, ny, threshold)) return;
      seen[ni] = 1;
      comp[ni] = 1;
      q.push(ni);
    };
    tryPush(x - 1, y);
    tryPush(x + 1, y);
    tryPush(x, y - 1);
    tryPush(x, y + 1);
  }
  return comp;
}

/** 被写体点を含む R≥しきい値連結成分（1bit/pixel・診断専用） */
export function buildMaskSubjectComponentBits(
  width: number,
  height: number,
  rgba: Uint8Array | Uint8ClampedArray,
  point: NormalizedPoint,
  threshold = SUBJECT_MASK_COMPONENT_THRESHOLD,
): Uint8Array | null {
  const seed = findNearestSubjectSeedPixel(width, height, rgba, point, threshold);
  if (!seed) return null;
  return floodMaskSubjectComponentBits(width, height, rgba, seed.x, seed.y, point, threshold);
}

export function computeSubjectCropRectFromMaskAtPoint(
  width: number,
  height: number,
  rgba: Uint8Array | Uint8ClampedArray,
  point: NormalizedPoint,
  threshold = SUBJECT_MASK_COMPONENT_THRESHOLD,
): { rect: SubjectCropRect; mode: SubjectCropFromMaskMode } | null {
  const seed = findNearestSubjectSeedPixel(width, height, rgba, point, threshold);
  if (!seed) return null;
  const tight = computeMaskSubjectComponentBBox(width, height, rgba, seed.x, seed.y, point, threshold);
  if (!tight) return null;
  const rect = padAndClampSubjectBBox(tight, width, height);
  return { rect, mode: 'マスク矩形' };
}

export function computeSubjectCropRect(
  imgW: number,
  imgH: number,
  point: NormalizedPoint,
  longSide = SUBJECT_CROP_LONG_SIDE,
): SubjectCropRect {
  if (imgW < 1 || imgH < 1) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  const aspect = imgW / imgH;
  let cropW: number;
  let cropH: number;
  if (aspect >= 1) {
    cropH = Math.min(imgH, longSide);
    cropW = cropH * aspect;
    if (cropW > imgW) {
      cropW = imgW;
      cropH = cropW / aspect;
    }
  } else {
    cropW = Math.min(imgW, longSide);
    cropH = cropW / aspect;
    if (cropH > imgH) {
      cropH = imgH;
      cropW = cropH * aspect;
    }
  }
  cropW = Math.max(1, Math.round(cropW));
  cropH = Math.max(1, Math.round(cropH));
  const cx = point.x * imgW;
  const cy = point.y * imgH;
  let x = Math.round(cx - cropW / 2);
  let y = Math.round(cy - cropH / 2);
  x = Math.min(imgW - cropW, Math.max(0, x));
  y = Math.min(imgH - cropH, Math.max(0, y));
  return { x, y, width: cropW, height: cropH };
}

/** 被写体点を下端とし、その上に窓を伸ばす顔上半分（目・眉・髪の生え際向け・収集/診断専用） */
export function computeUpperFaceHalfCropRect(
  imgW: number,
  imgH: number,
  point: NormalizedPoint,
  longSide = SUBJECT_CROP_LONG_SIDE,
): SubjectCropRect {
  const full = computeSubjectCropRect(imgW, imgH, point, longSide);
  const width = full.width;
  const height = Math.max(1, Math.round(full.height / 2));
  const cx = point.x * imgW;
  const cy = point.y * imgH;
  let x = Math.round(cx - width / 2);
  let y = Math.round(cy - height);
  x = Math.min(imgW - width, Math.max(0, x));
  y = Math.min(imgH - height, Math.max(0, y));
  return { x, y, width, height };
}

export function padAndClampSubjectBBox(
  bbox: SubjectCropRect,
  imgW: number,
  imgH: number,
  padFrac = SUBJECT_MASK_BBOX_PADDING_FRAC,
  minPad = SUBJECT_MASK_BBOX_MIN_PAD_PX,
): SubjectCropRect {
  const padX = Math.max(minPad, Math.round(bbox.width * padFrac));
  const padY = Math.max(minPad, Math.round(bbox.height * padFrac));
  let x = bbox.x - padX;
  let y = bbox.y - padY;
  let w = bbox.width + padX * 2;
  let h = bbox.height + padY * 2;
  if (x < 0) {
    w += x;
    x = 0;
  }
  if (y < 0) {
    h += y;
    y = 0;
  }
  if (x + w > imgW) w = imgW - x;
  if (y + h > imgH) h = imgH - y;
  w = Math.max(1, Math.round(w));
  h = Math.max(1, Math.round(h));
  x = Math.min(imgW - w, Math.max(0, Math.round(x)));
  y = Math.min(imgH - h, Math.max(0, Math.round(y)));
  return { x, y, width: w, height: h };
}

/** マスク座標系の矩形を別解像度の画像座標へ */
export function scaleSubjectCropRectToImage(
  rect: SubjectCropRect,
  fromW: number,
  fromH: number,
  toW: number,
  toH: number,
): SubjectCropRect {
  if (fromW < 1 || fromH < 1) return { x: 0, y: 0, width: Math.max(1, toW), height: Math.max(1, toH) };
  if (fromW === toW && fromH === toH) return { ...rect };
  const sx = toW / fromW;
  const sy = toH / fromH;
  let x = Math.round(rect.x * sx);
  let y = Math.round(rect.y * sy);
  let w = Math.round(rect.width * sx);
  let h = Math.round(rect.height * sy);
  w = Math.max(1, w);
  h = Math.max(1, h);
  x = Math.min(toW - w, Math.max(0, x));
  y = Math.min(toH - h, Math.max(0, y));
  if (x + w > toW) w = toW - x;
  if (y + h > toH) h = toH - y;
  return { x, y, width: Math.max(1, w), height: Math.max(1, h) };
}