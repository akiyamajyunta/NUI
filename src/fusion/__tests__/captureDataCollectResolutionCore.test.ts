import {
  farShiftOnBand,
  mixedRatioOnBand,
  pickTopMixedBoundaryBlocks,
  scaleCropRect,
  shiftNccOnBand,
} from '@/fusion/captureDataCollectResolutionCore';

describe('captureDataCollectResolutionCore', () => {
  it('外周帯の mixed 割合', () => {
    const mask = new Float32Array([0.1, 0.5, 0.95]);
    const band = new Uint8Array([1, 1, 1]);
    const stats = mixedRatioOnBand(mask, band);
    expect(stats.mixedPixels).toBe(1);
    expect(stats.mixedPercent).toBeCloseTo(33.3, 0);
  });

  it('境界帯の mixed 格子を非重複で選ぶ', () => {
    const w = 64;
    const h = 32;
    const mask = new Float32Array(w * h).fill(1);
    const band = new Uint8Array(w * h);
    for (let x = 4; x < 20; x += 1) {
      mask[8 * w + x] = 0.4;
      band[8 * w + x] = 1;
    }
    const blocks = pickTopMixedBoundaryBlocks(mask, band, w, h, 16, 8, 3);
    expect(blocks.length).toBeGreaterThanOrEqual(1);
    expect(blocks[0]!.y).toBeLessThanOrEqual(8);
  });

  it('同じ帯の平行ずれを NCC で戻す', () => {
    const w = 40;
    const h = 24;
    const a = new Float32Array(w * h).fill(0.2);
    const b = new Float32Array(w * h).fill(0.2);
    const band = new Uint8Array(w * h);
    for (let y = 8; y < 16; y += 1) {
      for (let x = 8; x < 28; x += 1) {
        a[y * w + x] = ((x + y) % 5) / 5;
        band[y * w + x] = 1;
      }
    }
    for (let y = 8; y < 16; y += 1) {
      for (let x = 8; x < 28; x += 1) {
        b[y * w + (x + 2)] = a[y * w + x]!;
      }
    }
    const shift = shiftNccOnBand(a, b, w, h, band, 4);
    expect(shift.dx).toBe(2);
    expect(shift.dy).toBe(0);
  });

  it('適用済み平行移動の上の FAR 残差', () => {
    const w = 30;
    const h = 20;
    const near = new Float32Array(w * h).fill(0.2);
    const far = new Float32Array(w * h).fill(0.2);
    const band = new Uint8Array(w * h);
    for (let y = 6; y < 14; y += 1) {
      for (let x = 6; x < 22; x += 1) {
        near[y * w + x] = 0.2 + ((x * 3 + y) % 7) / 10;
        band[y * w + x] = 1;
      }
    }
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) far[y * w + x] = near[y * w + x]!;
    }
    const found = farShiftOnBand(near, far, w, h, band, 1, 0, 0, 2);
    expect(found.extraDx).toBe(0);
    expect(found.extraDy).toBe(0);
  });

  it('プレビュー矩形をフル解像度へ比例拡大', () => {
    const full = scaleCropRect({ x: 10, y: 20, width: 40, height: 30 }, 1.875, 1.875);
    expect(full.x).toBeCloseTo(18.75);
    expect(full.width).toBeCloseTo(75);
  });
});
