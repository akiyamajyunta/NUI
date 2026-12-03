import { expandNearOneRegionsRgba, NEAR_MASK_ONE_THRESHOLD } from '@/fusion/maskNearExpandCore';

describe('expandNearOneRegionsRgba', () => {
  it('NEAR=1 の画素を半径2で外側へ広げる', () => {
    const w = 9;
    const h = 9;
    const stride = 4;
    const rgba = new Uint8Array(w * h * stride);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * stride;
        const g = x === 4 && y === 4 ? 255 : 80;
        rgba[i] = g;
        rgba[i + 1] = g;
        rgba[i + 2] = g;
      }
    }
    const out = expandNearOneRegionsRgba(rgba, w, h, stride, 2);
    const cx = (4 * w + 4) * stride;
    const rx = (4 * w + 6) * stride;
    expect(out[cx]).toBeGreaterThanOrEqual(NEAR_MASK_ONE_THRESHOLD);
    expect(out[rx]).toBeGreaterThanOrEqual(NEAR_MASK_ONE_THRESHOLD);
    const far = (0 * w + 8) * stride;
    expect(out[far]).toBe(80);
  });
});