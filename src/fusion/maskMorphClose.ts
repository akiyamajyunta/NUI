import { AlphaType, ColorType, Skia, type SkImage } from '@shopify/react-native-skia';
import { morphCloseMaskRgba } from '@/fusion/maskMorphCloseCore';

export { MASK_MORPH_CLOSE_ENABLED } from '@/config/constants';

export function morphCloseMask(mask: SkImage): SkImage {
  const w = mask.width();
  const h = mask.height();
  const info = {
    width: w,
    height: h,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  };
  const pixels = mask.readPixels(0, 0, info);
  if (!pixels) return mask;
  const rgba = pixels instanceof Uint8Array ? pixels : new Uint8Array(pixels.buffer);
  const closed = morphCloseMaskRgba(rgba, w, h, 4);
  const data = Skia.Data.fromBytes(closed);
  const image = Skia.Image.MakeImage(
    {
      width: w,
      height: h,
      alphaType: AlphaType.Opaque,
      colorType: ColorType.RGBA_8888,
    },
    data,
    w * 4,
  );
  return image ?? mask;
}