/** マスクに dilation→erosion（closing）をかけ、細い FAR 欠けを埋める */
export const MASK_MORPH_CLOSE_RADIUS = 1;

function sampleGray(bytes: Uint8Array, stride: number, x: number, y: number, w: number, h: number): number {
  if (x < 0 || y < 0 || x >= w || y >= h) return 0;
  return bytes[(y * w + x) * stride];
}

function morphOp(
  rgba: Uint8Array,
  w: number,
  h: number,
  stride: number,
  radius: number,
  combine: (vals: number[]) => number,
): Uint8Array {
  const out = new Uint8Array(rgba);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const vals: number[] = [];
      for (let dy = -radius; dy <= radius; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          vals.push(sampleGray(rgba, stride, x + dx, y + dy, w, h));
        }
      }
      const v = combine(vals);
      const i = (y * w + x) * stride;
      out[i] = v;
      out[i + 1] = v;
      out[i + 2] = v;
    }
  }
  return out;
}

/** グレースケールマスクの max 膨張（診断用 NEAR 外へ拡大など） */
export function dilateMaskRgba(
  rgba: Uint8Array,
  w: number,
  h: number,
  stride = 4,
  radius: number,
): Uint8Array {
  return morphOp(rgba, w, h, stride, radius, (vals) => Math.max(...vals));
}

export function morphCloseMaskRgba(
  rgba: Uint8Array,
  w: number,
  h: number,
  stride = 4,
  radius = MASK_MORPH_CLOSE_RADIUS,
): Uint8Array {
  const dilated = dilateMaskRgba(rgba, w, h, stride, radius);
  return morphOp(dilated, w, h, stride, radius, (vals) => Math.min(...vals));
}