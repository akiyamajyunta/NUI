import { mapTapToImagePixel } from '@/fusion/mapTapToImagePixel';
import { sampleMaskPoint } from '@/fusion/maskPointSampleCore';
import { DEFAULT_FUSION_PARAMS } from '@/config/constants';

describe('mapTapToImagePixel', () => {
  it('中央タップは画像中心付近', () => {
    const { x, y, inside } = mapTapToImagePixel(100, 50, 200, 100, 100, 50);
    expect(inside).toBe(true);
    expect(x).toBeGreaterThan(40);
    expect(x).toBeLessThan(60);
    expect(y).toBeGreaterThan(20);
    expect(y).toBeLessThan(30);
  });
});

describe('sampleMaskPoint', () => {
  it('3×3 平均が計算できる', () => {
    const w = 3;
    const h = 3;
    const fill = (v: number) => {
      const a = new Uint8Array(w * h * 4);
      for (let i = 0; i < w * h; i += 1) {
        a[i * 4] = v;
        a[i * 4 + 1] = v;
        a[i * 4 + 2] = v;
      }
      return a;
    };
    const maps = {
      w,
      h,
      nearBytes: fill(200),
      farBytes: fill(100),
      rawBytes: fill(128),
      maskBytes: fill(255),
      params: DEFAULT_FUSION_PARAMS,
    };
    const { center, avg3x3 } = sampleMaskPoint(maps, 1, 1);
    expect(center.byteNear).toBe(200);
    expect(avg3x3.byteNear).toBe(200);
    expect(center.mask).toBe(1);
  });
});