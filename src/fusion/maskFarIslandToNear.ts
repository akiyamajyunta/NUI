import { AlphaType, ColorType, Skia, type SkImage } from '@shopify/react-native-skia';
import { replaceSmallFarIslandsRgba } from '@/fusion/maskFarIslandToNearCore';

/** 再生成マスクの小さな FAR 島を NEAR=1 に（診断プレビュー専用） */
export function replaceSmallFarIslandsOnMask(mask: SkImage, maxAreaPx?: number): SkImage {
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
  const out = replaceSmallFarIslandsRgba(rgba, w, h, 4, maxAreaPx);
  const data = Skia.Data.fromBytes(out);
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