import { AlphaType, ColorType, Skia, type SkImage } from '@shopify/react-native-skia';
import {
  applySilhouetteInteriorToMask,
  computeSilhouetteRegionFull,
  type MaskSilhouetteStats,
} from '@/fusion/maskSilhouetteCore';
import type { FusionParams, MaskSilhouetteReport, NormalizedPoint } from '@/types';

function readRgba(image: SkImage): { bytes: Uint8Array; w: number; h: number } {
  const w = image.width();
  const h = image.height();
  const pixels = image.readPixels(0, 0, {
    width: w,
    height: h,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  });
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
  if (!image) throw new Error('silhouette mask raster failed');
  return image;
}

export function applyMaskSilhouetteInterior(
  mask: SkImage,
  subjectPoint: NormalizedPoint,
  params: FusionParams,
): { mask: SkImage; report: MaskSilhouetteReport } {
  const t0 = performance.now();
  const tRead = performance.now();
  const { bytes, w, h } = readRgba(mask);
  const readback = performance.now() - tRead;
  const { bytes: out, stats } = applySilhouetteInteriorToMask(bytes, w, h, subjectPoint, params);
  const tUp = performance.now();
  const image = rgbaToSkImage(out, w, h);
  const upload = performance.now() - tUp;
  const stages = { ...stats.stages, readback, upload };
  return {
    mask: image,
    report: {
      ms: performance.now() - t0,
      addedRatio: stats.addedRatio,
      regionRatio: stats.regionRatio,
      lowW: stats.lowW,
      lowH: stats.lowH,
      stages,
    },
  };
}

export function buildSilhouetteRegionImage(
  mask: SkImage,
  subjectPoint: NormalizedPoint,
  params: FusionParams,
): SkImage {
  const { bytes, w, h } = readRgba(mask);
  const { rgba } = computeSilhouetteRegionFull(bytes, w, h, subjectPoint, params);
  return rgbaToSkImage(rgba, w, h);
}