/** 分離可能な最大・最小フィルタ（正方カーネル、低解像度向け） */

export function dilateBinSeparable(bin: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  if (radius <= 0) return new Uint8Array(bin);
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let v = 0;
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      for (let ix = x0; ix <= x1; ix += 1) {
        v = Math.max(v, bin[y * w + ix]);
      }
      tmp[y * w + x] = v;
    }
  }
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x += 1) {
      let v = 0;
      for (let iy = y0; iy <= y1; iy += 1) {
        v = Math.max(v, tmp[iy * w + x]);
      }
      out[y * w + x] = v;
    }
  }
  return out;
}

export function erodeBinSeparable(bin: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  if (radius <= 0) return new Uint8Array(bin);
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let v = 1;
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      for (let ix = x0; ix <= x1; ix += 1) {
        v = Math.min(v, bin[y * w + ix]);
      }
      tmp[y * w + x] = v;
    }
  }
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x += 1) {
      let v = 1;
      for (let iy = y0; iy <= y1; iy += 1) {
        v = Math.min(v, tmp[iy * w + x]);
      }
      out[y * w + x] = v;
    }
  }
  return out;
}

export function closeBinSeparable(bin: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  if (radius <= 0) return new Uint8Array(bin);
  const dilated = dilateBinSeparable(bin, w, h, radius);
  return erodeBinSeparable(dilated, w, h, radius);
}

export function boxBlurFloatSeparable(
  src: Float32Array,
  w: number,
  h: number,
  radius: number,
): Float32Array {
  if (radius <= 0) return new Float32Array(src);
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let sum = 0;
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      const cnt = x1 - x0 + 1;
      for (let ix = x0; ix <= x1; ix += 1) sum += src[y * w + ix];
      tmp[y * w + x] = sum / cnt;
    }
  }
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    const cnt = y1 - y0 + 1;
    for (let x = 0; x < w; x += 1) {
      let sum = 0;
      for (let iy = y0; iy <= y1; iy += 1) sum += tmp[iy * w + x];
      out[y * w + x] = sum / cnt;
    }
  }
  return out;
}