export type MaskRawPassChannel = 'confidence' | 'm0';

const CHANNEL_OFFSET: Record<MaskRawPassChannel, number> = {
  confidence: 1,
  m0: 2,
};

/** パス1 RGBA から G または B をグレースケール RGBA に展開 */
export function rgbaChannelToGrayscale(
  src: Uint8Array,
  pixelCount: number,
  channel: MaskRawPassChannel,
): Uint8Array {
  const srcOff = CHANNEL_OFFSET[channel];
  const out = new Uint8Array(pixelCount * 4);
  for (let i = 0; i < pixelCount; i += 1) {
    const v = src[i * 4 + srcOff];
    const o = i * 4;
    out[o] = v;
    out[o + 1] = v;
    out[o + 2] = v;
    out[o + 3] = 255;
  }
  return out;
}