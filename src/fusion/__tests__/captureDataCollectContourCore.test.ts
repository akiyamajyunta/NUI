import {
  buildBoundaryBandMask,
  buildNearComponentAtSubject,
  buildUnionOfTopMidBandComponents,
  CONTOUR_BAND_WIDTH_OUTPUT_PX,
} from '@/fusion/captureDataCollectContourCore';
import { pickContourBandRegions } from '@/fusion/captureDataCollectRegionCore';

describe('buildNearComponentAtSubject', () => {
  it('被写体点を含む R≥0.5 連結成分を作る', () => {
    const w = 40;
    const h = 40;
    const maskR = new Float32Array(w * h).fill(0.05);
    for (let y = 15; y < 25; y += 1) {
      for (let x = 15; x < 25; x += 1) maskR[y * w + x] = 0.85;
    }
    const comp = buildNearComponentAtSubject(maskR, w, h, { x: 0.5, y: 0.5 });
    expect(comp).not.toBeNull();
    expect(comp![20 * w + 20]).toBe(1);
  });
});

describe('pickContourBandRegions with boundary band', () => {
  it('境界帯内の中間帯のみでスコア付け', () => {
    const w = 56;
    const h = 56;
    const maskR = new Float32Array(w * h).fill(0.05);
    for (let y = 20; y < 36; y += 1) {
      for (let x = 20; x < 36; x += 1) maskR[y * w + x] = 0.85;
    }
    for (let y = 18; y < 38; y += 1) {
      maskR[y * w + 19] = 0.35;
      maskR[y * w + 37] = 0.35;
    }
    const comp = buildNearComponentAtSubject(maskR, w, h, { x: 0.5, y: 0.5 })!;
    const band = buildBoundaryBandMask(comp, w, h, CONTOUR_BAND_WIDTH_OUTPUT_PX);
    const lowTex = new Uint8Array(w * h);
    const map = (r: { x: number; y: number; width: number; height: number }) => r;
    const { regions } = pickContourBandRegions(
      maskR,
      band,
      lowTex,
      w,
      h,
      map,
      [],
      14,
      7,
      20,
      80,
      w * h,
      'near-subject',
      false,
    );
    expect(regions.length).toBeGreaterThanOrEqual(1);
  });
});

describe('buildUnionOfTopMidBandComponents', () => {
  it('混合帯の面積上位成分の和集合を作る', () => {
    const w = 40;
    const h = 40;
    const maskR = new Float32Array(w * h).fill(1);
    for (let y = 2; y < 8; y += 1) {
      for (let x = 2; x < 8; x += 1) maskR[y * w + x] = 0.3;
    }
    for (let y = 20; y < 26; y += 1) {
      for (let x = 20; x < 24; x += 1) maskR[y * w + x] = 0.4;
    }
    const union = buildUnionOfTopMidBandComponents(maskR, w, h, 2);
    expect(union).not.toBeNull();
    expect(union![5 * w + 5]).toBe(1);
    expect(union![22 * w + 22]).toBe(1);
  });
});