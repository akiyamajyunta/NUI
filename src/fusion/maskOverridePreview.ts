import { AlphaType, ColorType, Skia } from '@shopify/react-native-skia';
import { loadImage } from '@/imaging/loadImage';
import { resizeSkImage } from '@/imaging/downscale';
import { fitLongSide } from '@/imaging/fitLongSide';
import { encodeToCacheJpeg } from '@/imaging/saveImage';
import { buildSharpnessMap } from '@/fusion/sharpness';
import { renderMaskRawPass1 } from '@/fusion/maskRawPassPreview';
import { applyMaskOverride } from '@/fusion/maskOverride';
import { renderMaskThroughFill } from '@/fusion/maskRenderStages';
import { maskPostProcessForStage, type MaskPostProcessStage } from '@/fusion/maskPostProcessStage';
import { reasonMapToRgba } from '@/fusion/floodFillDiag';
import { floodFillFromSubject } from '@/fusion/floodFillCore';
import type { FusionParams, NormalizedPoint } from '@/types';

export async function buildMaskOverridePreviewUri(
  nearUri: string,
  farUri: string,
  params: FusionParams,
  subjectPoint: NormalizedPoint,
  maskPostProcess: MaskPostProcessStage = 'C',
): Promise<string> {
  const [nearLoaded, farLoaded] = await Promise.all([loadImage(nearUri), loadImage(farUri)]);
  const work = fitLongSide(nearLoaded.width, nearLoaded.height, params.workLongSide);
  const nearWork = resizeSkImage(nearLoaded.image, work.width, work.height);
  const farWork = resizeSkImage(farLoaded.image, work.width, work.height);
  const sNear = buildSharpnessMap(nearWork, params.sharpWindowRadius);
  const sFar = buildSharpnessMap(farWork, params.sharpWindowRadius);
  const raw = renderMaskRawPass1(sNear, sFar, params);
  const maskRuntime = maskPostProcessForStage(maskPostProcess);
  const { mask } = renderMaskThroughFill(sNear, sFar, params, maskRuntime);
  if (!params.maskConnectedOverride) {
    throw new Error('連結上書きがオフです');
  }
  const { overrideMap } = applyMaskOverride(
    mask,
    nearWork,
    farWork,
    sNear,
    sFar,
    raw,
    subjectPoint,
    params,
  );
  return encodeToCacheJpeg(overrideMap, 'dbg-mask-ovr');
}

export async function buildMaskOverrideReasonPreviewUri(
  nearUri: string,
  farUri: string,
  params: FusionParams,
  subjectPoint: NormalizedPoint,
): Promise<string> {
  const [nearLoaded, farLoaded] = await Promise.all([loadImage(nearUri), loadImage(farUri)]);
  const work = fitLongSide(nearLoaded.width, nearLoaded.height, params.workLongSide);
  const nearWork = resizeSkImage(nearLoaded.image, work.width, work.height);
  const sNear = buildSharpnessMap(nearWork, params.sharpWindowRadius);
  const sFar = buildSharpnessMap(
    resizeSkImage(farLoaded.image, work.width, work.height),
    params.sharpWindowRadius,
  );
  const nearBytes = readRgba(nearWork);
  const { reasonMap } = floodFillFromSubject({
    nearBytes,
    nearSharp: readRgba(sNear),
    farSharp: readRgba(sFar),
    w: work.width,
    h: work.height,
    subjectPoint,
    colorDistMax: params.maskOverrideColorDist,
    maxRadiusPx: params.maskOverrideMaxRadiusPx,
    farSharpMax: params.maskOverrideFarSharpMax,
  });
  const rgba = reasonMapToRgba(reasonMap, work.width, work.height);
  const data = Skia.Data.fromBytes(rgba);
  const image = Skia.Image.MakeImage(
    {
      width: work.width,
      height: work.height,
      alphaType: AlphaType.Opaque,
      colorType: ColorType.RGBA_8888,
    },
    data,
    work.width * 4,
  );
  if (!image) throw new Error('reason preview failed');
  return encodeToCacheJpeg(image, 'dbg-mask-ovr-reason');
}

function readRgba(image: import('@shopify/react-native-skia').SkImage): Uint8Array {
  const w = image.width();
  const h = image.height();
  const pixels = image.readPixels(0, 0, {
    width: w,
    height: h,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  });
  if (!pixels) throw new Error('readPixels');
  return pixels instanceof Uint8Array ? pixels : new Uint8Array(pixels.buffer);
}