import { AlphaType, ColorType } from '@shopify/react-native-skia';
import { loadImage } from '@/imaging/loadImage';
import { resizeSkImage } from '@/imaging/downscale';
import { fitLongSide } from '@/imaging/fitLongSide';
import { buildSharpnessMap } from '@/fusion/sharpness';
import { renderMaskRawPass1 } from '@/fusion/maskRawPassPreview';
import type { MaskPointSampleMaps } from '@/fusion/maskPointSampleCore';
import type { FusionParams } from '@/types';

function readRgba(img: import('@shopify/react-native-skia').SkImage): Uint8Array {
  const w = img.width();
  const h = img.height();
  const info = {
    width: w,
    height: h,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  };
  const pixels = img.readPixels(0, 0, info);
  if (!pixels) throw new Error('readPixels failed');
  return pixels instanceof Uint8Array ? pixels : new Uint8Array(pixels.buffer);
}

export async function buildMaskPointSampleMaps(
  nearUri: string,
  farUri: string,
  params: FusionParams,
  maskUri: string | undefined,
): Promise<MaskPointSampleMaps> {
  const [nearLoaded, farLoaded] = await Promise.all([loadImage(nearUri), loadImage(farUri)]);
  const work = fitLongSide(nearLoaded.width, nearLoaded.height, params.workLongSide);
  const nearWork = resizeSkImage(nearLoaded.image, work.width, work.height);
  const farWork = resizeSkImage(farLoaded.image, work.width, work.height);
  const sNear = buildSharpnessMap(nearWork, params.sharpWindowRadius);
  const sFar = buildSharpnessMap(farWork, params.sharpWindowRadius);
  const raw = renderMaskRawPass1(sNear, sFar, params);

  let maskBytes: Uint8Array | null = null;
  if (maskUri) {
    const maskLoaded = await loadImage(maskUri);
    let maskImg = maskLoaded.image;
    if (maskImg.width() !== work.width || maskImg.height() !== work.height) {
      maskImg = resizeSkImage(maskImg, work.width, work.height);
    }
    maskBytes = readRgba(maskImg);
  }

  return {
    w: work.width,
    h: work.height,
    nearBytes: readRgba(sNear),
    farBytes: readRgba(sFar),
    rawBytes: readRgba(raw),
    maskBytes,
    params,
  };
}