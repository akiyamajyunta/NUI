import { rgbaChannelToGrayscale } from '@/fusion/maskRawPassChannelCore';

describe('rgbaChannelToGrayscale', () => {
  it('G チャンネルをグレーに複製', () => {
    const rgba = new Uint8Array([10, 20, 30, 255, 40, 50, 60, 255]);
    const out = rgbaChannelToGrayscale(rgba, 2, 'confidence');
    expect(out[0]).toBe(20);
    expect(out[1]).toBe(20);
    expect(out[4]).toBe(50);
  });

  it('B チャンネルをグレーに複製', () => {
    const rgba = new Uint8Array([10, 20, 200, 255]);
    const out = rgbaChannelToGrayscale(rgba, 1, 'm0');
    expect(out[0]).toBe(200);
    expect(out[2]).toBe(200);
  });
});