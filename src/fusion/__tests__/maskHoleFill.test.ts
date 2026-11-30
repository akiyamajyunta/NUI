import { fillSmallHolesMaskRgba } from '@/fusion/maskHoleFillCore';

describe('fillSmallHolesMaskRgba', () => {
  it('NEAR に囲まれた小穴を白で埋める', () => {
    const w = 7;
    const h = 7;
    const rgba = new Uint8Array(w * h * 4).fill(255);
    const far = 10;
    const near = 220;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        const v = x === 3 && y === 3 ? far : near;
        rgba[i] = v;
        rgba[i + 1] = v;
        rgba[i + 2] = v;
      }
    }
    const cx = 3;
    const cy = 3;
    const ci = (cy * w + cx) * 4;
    rgba[ci] = 10;
    rgba[ci + 1] = 10;
    rgba[ci + 2] = 10;
    const out = fillSmallHolesMaskRgba(rgba, w, h, 4);
    expect(out[ci]).toBe(255);
  });

  it('周囲が FAR の穴は埋めない', () => {
    const w = 5;
    const h = 5;
    const rgba = new Uint8Array(w * h * 4);
    rgba.fill(10);
    const out = fillSmallHolesMaskRgba(rgba, w, h, 4);
    expect(out[12]).toBe(10);
  });
});