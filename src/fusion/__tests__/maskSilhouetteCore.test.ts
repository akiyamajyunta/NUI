import { applySilhouetteInteriorToMask, buildSilhouetteSoftLowRes } from '@/fusion/maskSilhouetteCore';
import { DEFAULT_FUSION_PARAMS } from '@/config/constants';

function rgbaGray(w: number, h: number, fill: number, hole?: { x: number; y: number }): Uint8Array {
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    const x = i % w;
    const y = Math.floor(i / w);
    let v = fill;
    if (hole && x === hole.x && y === hole.y) v = 0;
    const o = i * 4;
    rgba[o] = v;
    rgba[o + 1] = v;
    rgba[o + 2] = v;
    rgba[o + 3] = 255;
  }
  return rgba;
}

describe('maskSilhouetteCore', () => {
  it('closing と穴埋めで内側を埋める', () => {
    const w = 32;
    const h = 32;
    const rgba = rgbaGray(w, h, 200, { x: 16, y: 16 });
    const lowGray = new Float32Array(w * h);
    for (let i = 0; i < w * h; i += 1) lowGray[i] = rgba[i * 4] / 255;
    const { soft } = buildSilhouetteSoftLowRes(
      lowGray,
      w,
      h,
      { x: 0.5, y: 0.5 },
      {
        ...DEFAULT_FUSION_PARAMS,
        maskSilhouetteCloseRadius: 2,
        maskSilhouetteShrinkPx: 0,
      },
      w,
      h,
    );
    expect(soft[16 * w + 16]).toBeGreaterThan(0.5);
  });

  it('マスクに NEAR を追加する', () => {
    const w = 32;
    const h = 32;
    const mask = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
        const band = x <= 4 || y <= 4 || x >= w - 5 || y >= h - 5;
        const v = band || edge ? 220 : 40;
        const o = (y * w + x) * 4;
        mask[o] = v;
        mask[o + 1] = v;
        mask[o + 2] = v;
        mask[o + 3] = 255;
      }
    }
    const { bytes, stats } = applySilhouetteInteriorToMask(mask, w, h, { x: 0.5, y: 0.5 }, {
      ...DEFAULT_FUSION_PARAMS,
      maskSilhouetteCloseRadius: 4,
      maskSilhouetteShrinkPx: 0,
    });
    expect(stats.addedRatio).toBeGreaterThan(0);
    expect(stats.lowW).toBeLessThanOrEqual(256);
    let maxV = 0;
    for (let i = 0; i < w * h; i += 1) maxV = Math.max(maxV, bytes[i * 4]);
    expect(maxV).toBeGreaterThan(200);
  });
});