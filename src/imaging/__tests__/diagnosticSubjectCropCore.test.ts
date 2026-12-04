import {
  computeMaskSubjectComponentBBox,
  computeSubjectCropRect,
  computeUpperFaceHalfCropRect,
  computeSubjectCropRectFromMaskAtPoint,
  findNearestSubjectSeedPixel,
  SUBJECT_CROP_LONG_SIDE,
  SUBJECT_MASK_COMPONENT_THRESHOLD,
} from '@/imaging/diagnosticSubjectCropCore';

function rgba(w: number, h: number, fill: (x: number, y: number) => number): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const v = Math.round(fill(x, y) * 255);
      const i = (y * w + x) * 4;
      out[i] = v;
      out[i + 1] = v;
      out[i + 2] = v;
      out[i + 3] = 255;
    }
  }
  return out;
}

describe('diagnosticSubjectCropCore', () => {
  it('フォールバック: 被写体点中心・長辺420', () => {
    const r = computeSubjectCropRect(2000, 1500, { x: 0.5, y: 0.45 });
    expect(r.height).toBeLessThanOrEqual(SUBJECT_CROP_LONG_SIDE + 1);
  });

  it('顔上半分: 被写体点を下端に上向き窓', () => {
    const point = { x: 0.5, y: 0.55 };
    const full = computeSubjectCropRect(1000, 800, point);
    const upper = computeUpperFaceHalfCropRect(1000, 800, point);
    expect(upper.width).toBe(full.width);
    expect(upper.height).toBe(Math.round(full.height / 2));
    expect(upper.y + upper.height).toBeGreaterThanOrEqual(Math.round(point.y * 800) - 1);
    expect(upper.y + upper.height).toBeLessThanOrEqual(Math.round(point.y * 800) + 1);
  });

  it('R≥0.9 の連結成分のみ（0.5 の背景帯はつながない）', () => {
    const w = 40;
    const h = 20;
    const point = { x: 0.25, y: 0.5 };
    const bytes = rgba(w, h, (x, y) => {
      if (x >= 4 && x <= 10 && y >= 5 && y <= 14) return 0.95;
      if (x >= 0 && y >= 9 && y <= 10) return 0.55;
      return 0;
    });
    const seed = findNearestSubjectSeedPixel(w, h, bytes, point)!;
    const tight = computeMaskSubjectComponentBBox(w, h, bytes, seed.x, seed.y, point)!;
    expect(tight.x).toBeGreaterThanOrEqual(2);
    expect(tight.x + tight.width).toBeLessThanOrEqual(12);
  });

  it('被写体点を含む連結成分のみ bbox（別塊は無視）', () => {
    const w = 20;
    const h = 10;
    const point = { x: 0.2, y: 0.5 };
    const bytes = rgba(w, h, (x, y) => {
      if (x >= 2 && x <= 5 && y >= 2 && y <= 6) return 0.95;
      if (x >= 14 && x <= 18) return 0.95;
      return 0;
    });
    const seed = findNearestSubjectSeedPixel(w, h, bytes, point)!;
    expect(
      computeMaskSubjectComponentBBox(w, h, bytes, seed.x, seed.y, point, SUBJECT_MASK_COMPONENT_THRESHOLD),
    ).toEqual({
      x: 2,
      y: 2,
      width: 4,
      height: 5,
    });
  });
});