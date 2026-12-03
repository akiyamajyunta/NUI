import { AlphaType, ColorType, Skia, type SkImage } from '@shopify/react-native-skia';
import { expandNearOneRegionsRgba } from '@/fusion/maskNearExpandCore';

/** 再生成済みマスクに対し NEAR=1 領域を外側へ max 膨張（診断プレビュー専用） */
export function expandNearMaskOutward(mask: SkImage, radiusPx?: number): SkImage {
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
  const expanded = expandNearOneRegionsRgba(rgba, w, h, 4, radiusPx);
  const data = Skia.Data.fromBytes(expanded);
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