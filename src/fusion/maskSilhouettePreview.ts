import { loadImage } from '@/imaging/loadImage';
import { resizeSkImage } from '@/imaging/downscale';
import { fitLongSide } from '@/imaging/fitLongSide';
import { encodeToCacheJpeg } from '@/imaging/saveImage';
import { buildSharpnessMap } from '@/fusion/sharpness';
import { renderMaskThroughFill } from '@/fusion/maskRenderStages';
import { applyMaskOverride } from '@/fusion/maskOverride';
import { buildSilhouetteRegionImage } from '@/fusion/maskSilhouette';
import { maskPostProcessForStage, type MaskPostProcessStage } from '@/fusion/maskPostProcessStage';
import type { FusionParams, NormalizedPoint } from '@/types';

/** 表示用: シルエット内側領域のみ（合成パイプライン上のマスクから生成） */
export async function buildMaskSilhouettePreviewUri(
  nearUri: string,
  farUri: string,
  params: FusionParams,
  subjectPoint: NormalizedPoint,
  maskPostProcess: MaskPostProcessStage = 'C',
): Promise<string> {
  if (!params.maskSilhouetteEnabled) {
    throw new Error('シルエットがオフです');
  }
  const [nearLoaded, farLoaded] = await Promise.all([loadImage(nearUri), loadImage(farUri)]);
  const work = fitLongSide(nearLoaded.width, nearLoaded.height, params.workLongSide);
  const nearWork = resizeSkImage(nearLoaded.image, work.width, work.height);
  const farWork = resizeSkImage(farLoaded.image, work.width, work.height);
  const sNear = buildSharpnessMap(nearWork, params.sharpWindowRadius);
  const sFar = buildSharpnessMap(farWork, params.sharpWindowRadius);
  const maskRuntime = maskPostProcessForStage(maskPostProcess);
  const { mask, raw } = renderMaskThroughFill(sNear, sFar, params, maskRuntime);
  let workMask = mask;
  if (params.maskConnectedOverride) {
    workMask = applyMaskOverride(
      mask,
      nearWork,
      farWork,
      sNear,
      sFar,
      raw,
      subjectPoint,
      params,
    ).mask;
  }
  const region = buildSilhouetteRegionImage(workMask, subjectPoint, params);
  return encodeToCacheJpeg(region, 'dbg-mask-sil');
}