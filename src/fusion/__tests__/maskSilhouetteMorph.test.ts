import { closeBinSeparable, dilateBinSeparable } from '@/fusion/maskSilhouetteMorph';

describe('maskSilhouetteMorph', () => {
  it('分離膨胀で細線を接続', () => {
    const w = 9;
    const h = 3;
    const bin = new Uint8Array(w * h);
    bin[4] = 1;
    bin[5] = 0;
    bin[6] = 1;
    const d = dilateBinSeparable(bin, w, h, 1);
    expect(d[5]).toBe(1);
  });

  it('closingで隙間を埋める', () => {
    const w = 9;
    const h = 3;
    const bin = new Uint8Array(w * h);
    bin[3] = 1;
    bin[5] = 1;
    const c = closeBinSeparable(bin, w, h, 1);
    expect(c[4]).toBe(1);
  });
});