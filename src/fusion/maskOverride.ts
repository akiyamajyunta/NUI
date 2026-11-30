import { AlphaType, ColorType, Skia, type SkImage } from '@shopify/react-native-skia';
import {
  applyMaskOverridesCpu,
  overrideFlagsToRgba,
} from '@/fusion/maskOverrideCore';
import type { FusionParams, MaskOverrideReport, NormalizedPoint } from '@/types';

function readRgba(image: SkImage): { bytes: Uint8Array; w: number; h: number } {
  const w = image.width();
  const h = image.height();
  const info = {
    width: w,
    height: h,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  };
  const pixels = image.readPixels(0, 0, info);
  if (!pixels) throw new Error('readPixels failed');
  const bytes = pixels instanceof Uint8Array ? pixels : new Uint8Array(pixels.buffer);
  return { bytes, w, h };
}

function rgbaToSkImage(rgba: Uint8Array, w: number, h: number): SkImage {
  const data = Skia.Data.fromBytes(rgba);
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
  if (!image) throw new Error('mask override raster failed');
  return image;
}

export function applyMaskOverride(
  mask: SkImage,
  nearWork: SkImage,
  farWork: SkImage,
  sharpNear: SkImage,
  sharpFar: SkImage,
  rawPass: SkImage,
  subjectPoint: NormalizedPoint,
  params: FusionParams,
): { mask: SkImage; overrideMap: SkImage; report: MaskOverrideReport } {
  const t0 = performance.now();
  const maskR = readRgba(mask);
  const near = readRgba(nearWork);
  const far = readRgba(farWork);
  const sn = readRgba(sharpNear);
  const sf = readRgba(sharpFar);
  const raw = readRgba(rawPass);
  const { maskOut, overrideFlags, stats } = applyMaskOverridesCpu(
    maskR.bytes,
    near.bytes,
    far.bytes,
    sn.bytes,
    sf.bytes,
    raw.bytes,
    maskR.w,
    maskR.h,
    subjectPoint,
    params,
  );
  const ms = performance.now() - t0;
  return {
    mask: rgbaToSkImage(maskOut, maskR.w, maskR.h),
    overrideMap: rgbaToSkImage(overrideFlagsToRgba(overrideFlags, maskR.w, maskR.h), maskR.w, maskR.h),
    report: { ms, ...stats },
  };
}