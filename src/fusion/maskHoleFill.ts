import { AlphaType, ColorType, Skia, type SkImage } from '@shopify/react-native-skia';
import { fillSmallHolesMaskRgba } from '@/fusion/maskHoleFillCore';

export { MASK_HOLE_FILL_ENABLED } from '@/config/constants';

export function fillSmallHolesInMask(mask: SkImage): SkImage {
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
  const filled = fillSmallHolesMaskRgba(rgba, w, h, 4);
  const data = Skia.Data.fromBytes(filled);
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