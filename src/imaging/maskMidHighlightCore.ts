/** マスク 0〜1（R チャネル想定）で中間帯 0.1〜0.9 を色強調した RGBA を返す */

export const MASK_MID_LO = 0.1;
export const MASK_MID_HI = 0.9;

/** 中間値の強調色（マゼンタ寄り） */
export const MASK_MID_HIGHLIGHT_RGB = { r: 255, g: 64, b: 220 } as const;

export function isMaskMidValue(v01: number, lo = MASK_MID_LO, hi = MASK_MID_HI): boolean {
  return v01 > lo && v01 < hi;
}

/**
 * 入力 RGBA（マスクは概ねグレー）を、中間帯だけ色付けしたバッファに変換。
 * それ以外はグレースケール（R）を保つ。
 */
export function colorizeMaskMidHighlightRgba(
  src: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  lo = MASK_MID_LO,
  hi = MASK_MID_HI,
): Uint8Array {
  const n = width * height * 4;
  if (src.length < n) throw new Error('mask rgba buffer too short');
  const out = new Uint8Array(n);
  const { r: hr, g: hg, b: hb } = MASK_MID_HIGHLIGHT_RGB;
  for (let i = 0; i < n; i += 4) {
    const v = src[i]! / 255;
    if (isMaskMidValue(v, lo, hi)) {
      // 中間ほど強く色付け（端の 0.1/0.9 付近は弱く）
      const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
      const edge = 1 - Math.abs(t - 0.5) * 2;
      const mix = 0.35 + 0.65 * edge;
      const g = src[i]!;
      out[i] = Math.round(g * (1 - mix) + hr * mix);
      out[i + 1] = Math.round(g * (1 - mix) + hg * mix);
      out[i + 2] = Math.round(g * (1 - mix) + hb * mix);
      out[i + 3] = 255;
    } else {
      out[i] = src[i]!;
      out[i + 1] = src[i]!;
      out[i + 2] = src[i]!;
      out[i + 3] = 255;
    }
  }
  return out;
}