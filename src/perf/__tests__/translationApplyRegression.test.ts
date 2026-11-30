import { decideTranslationApply, searchPostScaleTranslation } from '@/perf/postScaleTranslation';

function sampleBilinear(src: Float32Array, w: number, h: number, x: number, y: number): number {
  if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return 0;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, w - 1);
  const y1 = Math.min(y0 + 1, h - 1);
  const tx = x - x0;
  const ty = y - y0;
  const v00 = src[y0 * w + x0];
  const v10 = src[y0 * w + x1];
  const v01 = src[y1 * w + x0];
  const v11 = src[y1 * w + x1];
  return v00 * (1 - tx) * (1 - ty) + v10 * tx * (1 - ty) + v01 * (1 - tx) * ty + v11 * tx * ty;
}

/** farSampleAt の逆。指定 scale と (dx,dy) で NEAR に重なる FAR を作る */
function farForScaleShift(
  near: Float32Array,
  w: number,
  h: number,
  scale: number,
  dx: number,
  dy: number,
): Float32Array {
  const far = new Float32Array(w * h);
  const cx = w * 0.5;
  const cy = h * 0.5;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const nx = (x - cx) * scale + cx + dx;
      const ny = (y - cy) * scale + cy + dy;
      far[y * w + x] = sampleBilinear(near, w, h, nx, ny);
    }
  }
  return far;
}

function downsample2(src: Float32Array, w: number, h: number): Float32Array {
  const w2 = w >> 1;
  const h2 = h >> 1;
  const out = new Float32Array(w2 * h2);
  for (let y = 0; y < h2; y += 1) {
    for (let x = 0; x < w2; x += 1) out[y * w2 + x] = src[y * 2 * w + x * 2];
  }
  return out;
}

describe('translation apply regression', () => {
  it('1.03倍・dx=+1.5・dy=−2 を 0.5px 以内で復元する', () => {
    const w = 160;
    const h = 120;
    const scale = 1.03;
    const dx = 1.5;
    const dy = -2;
    const near = new Float32Array(w * h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        near[y * w + x] = 0.5 + 0.4 * Math.sin(x * 0.18) * Math.cos(y * 0.15);
      }
    }
    const far = farForScaleShift(near, w, h, scale, dx, dy);
    const probe = searchPostScaleTranslation({
      coarse: {
        grayNear: downsample2(near, w, h),
        grayFar: downsample2(far, w, h),
        w: w >> 1,
        h: h >> 1,
      },
      fine: { grayNear: near, grayFar: far, w, h },
      subjectDisplay: { x: -1, y: -1 },
      appliedScale: scale,
      outputWidth: w,
      outputHeight: h,
      minGain: 0.003,
    });
    expect(Math.abs(probe.bestDx - dx)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(probe.bestDy - dy)).toBeLessThanOrEqual(0.5);
    expect(probe.applied).toBe(true);
  });

  it('改善量が 0.003 未満なら適用しない', () => {
    const d = decideTranslationApply(1.5, -2, 0.9, 0.902, 0.003);
    expect(d.applied).toBe(false);
    expect(d.appliedDx).toBe(0);
    expect(d.appliedDy).toBe(0);
    expect(d.nccAfter).toBe(d.nccBefore);
  });

  it('診断値（改善量 +0.0249、dx=−1、dy=−2）は適用する', () => {
    const nccBefore = 0.88;
    const d = decideTranslationApply(-1, -2, nccBefore, nccBefore + 0.0249, 0.003);
    expect(d.applied).toBe(true);
    expect(d.appliedDx).toBe(-1);
    expect(d.appliedDy).toBe(-2);
    expect(d.nccAfter - d.nccBefore).toBeCloseTo(0.0249, 4);
  });
});