import {
  buildBoundaryBandMask,
  buildNearComponentAtSubject,
} from '@/fusion/captureDataCollectContourCore';
import {
  pickContourBandRegions,
  pickDiffRegionsOffVsOthers,
} from '@/fusion/captureDataCollectRegionCore';

describe('pickContourBandRegions', () => {
  it('境界帯内で非重複3枠を埋める', () => {
    const w = 56;
    const h = 56;
    const maskR = new Float32Array(w * h).fill(0.05);
    for (let y = 10; y < 30; y += 1) {
      for (let x = 10; x < 30; x += 1) maskR[y * w + x] = 0.85;
    }
    for (let y = 9; y < 31; y += 1) {
      maskR[y * w + 9] = 0.4;
      maskR[y * w + 30] = 0.4;
    }
    const comp = buildNearComponentAtSubject(maskR, w, h, { x: 0.5, y: 0.5 })!;
    const band = buildBoundaryBandMask(comp, w, h, 8);
    const lowTex = new Uint8Array(w * h);
    const map = (r: { x: number; y: number; width: number; height: number }) => ({
      ...r,
      x: r.x * 2,
      y: r.y * 2,
      width: r.width * 2,
      height: r.height * 2,
    });
    const { regions, failures, diagnostics } = pickContourBandRegions(
      maskR,
      band,
      lowTex,
      w,
      h,
      map,
      [],
      14,
      7,
      28,
      120,
      w * h,
      'near-subject',
      false,
    );
    expect(diagnostics.contourCandidateCells).toBeGreaterThan(0);
    expect(regions.length).toBeGreaterThanOrEqual(1);
    expect(regions[0]?.label).toBe('輪郭帯1');
    expect(regions.length + failures.length).toBe(3);
  });
});

describe('pickDiffRegionsOffVsOthers', () => {
  it('全OFFと他2列の差分合算で上位を選ぶ', () => {
    const w = 40;
    const h = 40;
    const n = w * h;
    const off = new Float32Array(n).fill(0);
    const a = new Float32Array(n).fill(0);
    const b = new Float32Array(n).fill(0);
    for (let y = 8; y < 20; y += 1) {
      for (let x = 8; x < 20; x += 1) {
        a[y * w + x] = 1;
        b[y * w + x] = 1;
      }
    }
    const map = (r: { x: number; y: number; width: number; height: number }) => r;
    const { regions } = pickDiffRegionsOffVsOthers(
      off,
      a,
      b,
      w,
      h,
      map,
      [{ x: 0, y: 0, width: 4, height: 4 }],
      10,
      5,
      12,
    );
    expect(regions.length).toBeGreaterThanOrEqual(1);
    expect(regions[0]?.label).toBe('差分1');
  });
});