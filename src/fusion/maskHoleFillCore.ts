/** マスク（0〜1）の小さな FAR 穴を、周囲が NEAR なら NEAR(1) で埋める */
export const MASK_HOLE_MAX_CENTER = 0.42;
export const MASK_HOLE_NEIGHBOR_MIN = 0.62;
export const MASK_HOLE_NEIGHBOR_COUNT = 14;
const HOLE_RADIUS = 2;

function maskSample(bytes: Uint8Array, stride: number, x: number, y: number, w: number, h: number): number {
  if (x < 0 || y < 0 || x >= w || y >= h) return 0;
  return bytes[(y * w + x) * stride] / 255;
}

export function fillSmallHolesMaskRgba(
  rgba: Uint8Array,
  w: number,
  h: number,
  stride = 4,
): Uint8Array {
  const out = new Uint8Array(rgba);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * stride;
      const center = out[i] / 255;
      if (center > MASK_HOLE_MAX_CENTER) continue;
      let nearCount = 0;
      for (let dy = -HOLE_RADIUS; dy <= HOLE_RADIUS; dy += 1) {
        for (let dx = -HOLE_RADIUS; dx <= HOLE_RADIUS; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          if (maskSample(rgba, stride, x + dx, y + dy, w, h) >= MASK_HOLE_NEIGHBOR_MIN) {
            nearCount += 1;
          }
        }
      }
      if (nearCount >= MASK_HOLE_NEIGHBOR_COUNT) {
        out[i] = 255;
        out[i + 1] = 255;
        out[i + 2] = 255;
        out[i + 3] = 255;
      }
    }
  }
  return out;
}