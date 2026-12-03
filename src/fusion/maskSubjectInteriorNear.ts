import { AlphaType, ColorType, Skia, type SkImage } from '@shopify/react-native-skia';
import {
  fillInteriorHolesInComponent,
  mergeMaskWithSubjectInteriorNear,
} from '@/fusion/maskSubjectInteriorNearCore';
import { buildMaskSubjectComponentBits } from '@/imaging/diagnosticSubjectCropCore';
import type { NormalizedPoint } from '@/types';

/** 再生成マスク上の被写体成分を穴埋めし NEAR 固定オーバーレイと max（診断専用） */
export function applySubjectInteriorNearToMask(mask: SkImage, subjectPoint: NormalizedPoint): SkImage | null {
  const w = mask.width();
  const h = mask.height();
  const info = {
    width: w,
    height: h,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  };
  const pixels = mask.readPixels(0, 0, info);
  if (!pixels) return null;
  const rgba = pixels instanceof Uint8Array ? pixels : new Uint8Array(pixels.buffer);
  const comp = buildMaskSubjectComponentBits(w, h, rgba, subjectPoint);
  if (!comp) return null;
  const filled = fillInteriorHolesInComponent(comp, w, h);
  const merged = mergeMaskWithSubjectInteriorNear(rgba, filled, w, h, 4);
  const data = Skia.Data.fromBytes(merged);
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
  return image ?? null;
}