import { applyMaskOverridesCpu } from '@/fusion/maskOverrideCore';
import { DEFAULT_FUSION_PARAMS } from '@/config/constants';

describe('applyMaskOverridesCpu', () => {
  it('洪水塗りで類似色を NEAR に上書き', () => {
    const w = 3;
    const h = 3;
    const n = w * h;
    const mask = new Uint8Array(n * 4).fill(0);
    const near = new Uint8Array(n * 4);
    const far = new Uint8Array(n * 4);
    const sn = new Uint8Array(n * 4);
    const sf = new Uint8Array(n * 4);
    const raw = new Uint8Array(n * 4);
    for (let i = 0; i < n; i += 1) {
      near[i * 4] = 200;
      near[i * 4 + 1] = 100;
      near[i * 4 + 2] = 50;
      far[i * 4] = 10;
      far[i * 4 + 1] = 10;
      far[i * 4 + 2] = 10;
      sn[i * 4] = 10;
      sf[i * 4] = 10;
      raw[i * 4 + 2] = 0;
    }
    const { maskOut, stats } = applyMaskOverridesCpu(
      mask,
      near,
      far,
      sn,
      sf,
      raw,
      w,
      h,
      { x: 1 / 3, y: 1 / 3 },
      DEFAULT_FUSION_PARAMS,
    );
    expect(maskOut[4 * 4]).toBe(255);
    expect(stats.floodCount).toBeGreaterThan(0);
  });
});