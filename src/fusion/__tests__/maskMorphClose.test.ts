import { morphCloseMaskRgba } from '@/fusion/maskMorphCloseCore';

function writeGray(rgba: Uint8Array, w: number, x: number, y: number, v: number, stride = 4) {
  const i = (y * w + x) * stride;
  rgba[i] = v;
  rgba[i + 1] = v;
  rgba[i + 2] = v;
}

describe('morphCloseMaskRgba', () => {
  it('1px の FAR 筋を閉じる', () => {
    const w = 5;
    const h = 3;
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        writeGray(rgba, w, x, y, x === 2 ? 0 : 255);
      }
    }
    const out = morphCloseMaskRgba(rgba, w, h, 4, 1);
    expect(out[(1 * w + 2) * 4] / 255).toBeGreaterThan(0.9);
  });
});