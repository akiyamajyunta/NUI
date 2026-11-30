import {
  POST_SCALE_TRANS_RANGE_PX,
  POST_SCALE_TRANS_STEP_PX,
} from '@/perf/alignScaleDiagnosticCore';
import {
  POST_SCALE_FINE_RADIUS_PX,
  searchPostScaleTranslation,
} from '@/perf/postScaleTranslation';

function downsample2(src: Float32Array, w: number, h: number): { gray: Float32Array; w: number; h: number } {
  const w2 = w >> 1;
  const h2 = h >> 1;
  const gray = new Float32Array(w2 * h2);
  for (let y = 0; y < h2; y += 1) {
    for (let x = 0; x < w2; x += 1) {
      gray[y * w2 + x] = src[y * 2 * w + x * 2];
    }
  }
  return { gray, w: w2, h: h2 };
}

describe('searchPostScaleTranslation', () => {
  it('粗探索は ±3px step1 の49点、精密は ±1px', () => {
    const steps = POST_SCALE_TRANS_RANGE_PX * 2 + 1;
    expect(steps * steps).toBe(49);
    expect(POST_SCALE_TRANS_STEP_PX).toBe(1);
    expect(POST_SCALE_FINE_RADIUS_PX).toBe(1);
  });

  it('長辺160上の整数ずれを粗→精密で見つける', () => {
    const w = 160;
    const h = 120;
    const near = new Float32Array(w * h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        near[y * w + x] = 0.5 + 0.45 * Math.sin(x * 0.2) * Math.cos(y * 0.17);
      }
    }
    const dx = 2;
    const dy = -1;
    const far = near.slice();
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const sx = x + dx;
        const sy = y + dy;
        far[y * w + x] =
          sx >= 0 && sy >= 0 && sx < w && sy < h ? near[sy * w + sx] : near[y * w + x];
      }
    }
    const coarseNear = downsample2(near, w, h);
    const coarseFar = downsample2(far, w, h);
    const probe = searchPostScaleTranslation({
      coarse: { grayNear: coarseNear.gray, grayFar: coarseFar.gray, w: coarseNear.w, h: coarseNear.h },
      fine: { grayNear: near, grayFar: far, w, h },
      subjectDisplay: { x: -1, y: -1 },
      appliedScale: 1,
      outputWidth: 800,
      outputHeight: 600,
    });
    expect(probe.bestDx).toBeCloseTo(dx, 0);
    expect(probe.bestDy).toBeCloseTo(dy, 0);
    expect(probe.dxOutput).toBeCloseTo(dx * (800 / w), 0);
    expect(probe.dyOutput).toBeCloseTo(dy * (600 / h), 0);
    expect(probe.coarseMs).toBeGreaterThan(0);
    expect(probe.fineMs).toBeGreaterThan(0);
    expect(probe.ms).toBeLessThan(500);
  });
});
