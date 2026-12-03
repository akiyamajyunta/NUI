import type { SubjectCropRect } from '@/imaging/diagnosticSubjectCropCore';

export type CompareRegion = {
  id: 'face' | 'diff1' | 'diff2';
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type DiffBlockScore = {
  x: number;
  y: number;
  width: number;
  height: number;
  score: number;
};

function rectsOverlap(a: SubjectCropRect, b: SubjectCropRect, minGap: number): boolean {
  const ax1 = a.x + a.width + minGap;
  const ay1 = a.y + a.height + minGap;
  const bx0 = b.x - minGap;
  const by0 = b.y - minGap;
  if (a.x > bx0 + b.width || b.x > ax1) return false;
  if (a.y > by0 + b.height || b.y > ay1) return false;
  return true;
}

function blockScore(
  grayA: Float32Array,
  grayB: Float32Array,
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
      s += Math.abs(grayA[i]! - grayB[i]!);
    }
  }
  return s;
}

/** 低解像度グレー上で差分の大きいブロックを上位2件（顔窓と重ならない） */
export function pickTopDiffRectsOnGray(
  grayA: Float32Array,
  grayB: Float32Array,
  w: number,
  h: number,
  mapToFull: (r: SubjectCropRect) => SubjectCropRect,
  exclude: SubjectCropRect,
  blockSize: number,
  stride: number,
  minCrop: number,
): CompareRegion[] {
  const scores: DiffBlockScore[] = [];
  for (let y = 0; y + blockSize <= h; y += stride) {
    for (let x = 0; x + blockSize <= w; x += stride) {
      scores.push({
        x,
        y,
        width: blockSize,
        height: blockSize,
        score: blockScore(grayA, grayB, w, x, y, blockSize),
      });
    }
  }
  scores.sort((a, b) => b.score - a.score);
  const picked: CompareRegion[] = [];
  const taken: SubjectCropRect[] = [exclude];
  for (const s of scores) {
    const scaled = mapToFull({ x: s.x, y: s.y, width: s.width, height: s.height });
    const side = Math.max(minCrop, Math.max(scaled.width, scaled.height));
    const cx = scaled.x + scaled.width / 2;
    const cy = scaled.y + scaled.height / 2;
    const candidate: SubjectCropRect = {
      x: Math.round(cx - side / 2),
      y: Math.round(cy - side / 2),
      width: side,
      height: side,
    };
    if (taken.some((t) => rectsOverlap(t, candidate, 8))) continue;
    picked.push({
      id: picked.length === 0 ? 'diff1' : 'diff2',
      label: picked.length === 0 ? '差分上位1' : '差分上位2',
      x: candidate.x,
      y: candidate.y,
      width: candidate.width,
      height: candidate.height,
    });
    taken.push(candidate);
    if (picked.length >= 2) break;
  }
  return picked;
}