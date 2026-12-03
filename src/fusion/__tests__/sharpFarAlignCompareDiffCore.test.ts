import { pickTopDiffRectsOnGray } from '@/fusion/sharpFarAlignCompareDiffCore';

describe('pickTopDiffRectsOnGray', () => {
  it('差の大きいブロックを2件選ぶ', () => {
    const w = 80;
    const h = 60;
    const n = w * h;
    const a = new Float32Array(n);
    const b = new Float32Array(n);
    for (let y = 20; y < 35; y += 1) {
      for (let x = 50; x < 65; x += 1) {
        a[y * w + x] = 0;
        b[y * w + x] = 1;
      }
    }
    for (let y = 5; y < 20; y += 1) {
      for (let x = 5; x < 20; x += 1) {
        a[y * w + x] = 0.2;
        b[y * w + x] = 0.9;
      }
    }
    const exclude = { x: 0, y: 0, width: 10, height: 10 };
    const scale = 2;
    const map = (r: { x: number; y: number; width: number; height: number }) => ({
      x: r.x * scale,
      y: r.y * scale,
      width: r.width * scale,
      height: r.height * scale,
    });
    const picked = pickTopDiffRectsOnGray(a, b, w, h, map, exclude, 10, 5, 20);
    expect(picked).toHaveLength(2);
    expect(picked[0]?.id).toBe('diff1');
    expect(picked[1]?.id).toBe('diff2');
  });
});