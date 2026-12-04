import type { SkImage } from '@shopify/react-native-skia';
import { fitLongSide, resizeSkImage } from '@/imaging/downscale';
import { applyMaskOverride } from '@/fusion/maskOverride';
import { fillSmallHolesInMask } from '@/fusion/maskHoleFill';
import { morphCloseMask } from '@/fusion/maskMorphClose';
import { renderMaskThroughFill } from '@/fusion/maskRenderStages';
import { applyMaskSilhouetteInterior } from '@/fusion/maskSilhouette';
import {
  DEFAULT_MASK_POST_PROCESS_STAGE,
  maskPostProcessForStage,
  type MaskPostProcessRuntime,
} from '@/fusion/maskPostProcessStage';
import { warpFarToNearWorkGrid } from '@/fusion/diagnosticWarpFarForSharpness';
import { blurSingleChannel, buildSharpnessMap } from '@/fusion/sharpness';
import { loadImage } from '@/imaging/loadImage';
import type { FusionParams, FusionResult, NormalizedPoint } from '@/types';

/** 診断プレビュー用の鮮鋭度窓（本番既定 6 は不変） */
export const DIAG_MASK_SHARP_WINDOW_RADIUS = 3;

export type DiagnosticMaskRerenderOpts = {
  nearFallbackEnabled?: boolean;
  /** 指定時は debug 鮮鋭度マップを使わず当該半径で再計算 */
  sharpWindowRadius?: number;
  /**
   * true: ブレンドと同じ幾何で FAR 鮮鋭度を計算。
   * false: 未ワープ FAR から計算（debug マップは使わない）。
   * 未指定: 本番 fuse が保存した鮮鋭度マップを使う。
   */
  sharpFarAfterAlign?: boolean;
};

/** 診断プレビュー: マスクのみ差し替え再生成（fuse 本番は不変） */
export async function rerenderMaskForDiagnostic(
  result: FusionResult,
  params: FusionParams,
  opts: DiagnosticMaskRerenderOpts,
  subjectPoint?: NormalizedPoint,
): Promise<SkImage | null> {
  const dbg = result.debug;
  if (!dbg?.nearUri || !dbg?.farUri) return null;
  const [nearLoaded, farLoaded] = await Promise.all([loadImage(dbg.nearUri), loadImage(dbg.farUri)]);
  const nearImg = nearLoaded.image;
  const farImg = farLoaded.image;
  const outW = nearImg.width();
  const outH = nearImg.height();
  const work = fitLongSide(outW, outH, params.workLongSide);
  const nearWork = resizeSkImage(nearImg, work.width, work.height);
  const farWork = resizeSkImage(farImg, work.width, work.height);
  const workW = work.width;
  const workH = work.height;
  const radius =
    opts.sharpWindowRadius != null ? opts.sharpWindowRadius : params.sharpWindowRadius;
  let sharpNear: SkImage;
  let sharpFar: SkImage;
  if (opts.sharpFarAfterAlign === true) {
    sharpNear = buildSharpnessMap(nearWork, radius);
    const farAligned = warpFarToNearWorkGrid(farWork, workW, workH, {
      width: result.width,
      height: result.height,
      alignOffset: result.alignOffset,
      scaleCorrection: result.scaleCorrection,
      postScaleTranslation: result.postScaleTranslation,
    });
    sharpFar = buildSharpnessMap(farAligned, radius);
  } else if (opts.sharpFarAfterAlign === false) {
    sharpNear = buildSharpnessMap(nearWork, radius);
    sharpFar = buildSharpnessMap(farWork, radius);
  } else if (opts.sharpWindowRadius != null) {
    sharpNear = buildSharpnessMap(nearWork, opts.sharpWindowRadius);
    sharpFar = buildSharpnessMap(farWork, opts.sharpWindowRadius);
  } else if (dbg.sharpNearUri && dbg.sharpFarUri) {
    const [sn, sf] = await Promise.all([loadImage(dbg.sharpNearUri), loadImage(dbg.sharpFarUri)]);
    sharpNear = sn.image;
    sharpFar = sf.image;
  } else {
    sharpNear = buildSharpnessMap(nearWork, params.sharpWindowRadius);
    sharpFar = buildSharpnessMap(farWork, params.sharpWindowRadius);
  }
  const baseRuntime: MaskPostProcessRuntime =
    result.maskPostProcess ?? maskPostProcessForStage(DEFAULT_MASK_POST_PROCESS_STAGE);
  const runtime: MaskPostProcessRuntime = {
    ...baseRuntime,
    ...(opts.nearFallbackEnabled !== undefined
      ? { nearFallbackEnabled: opts.nearFallbackEnabled }
      : {}),
  };
  const { mask: filled, raw } = renderMaskThroughFill(sharpNear, sharpFar, params, runtime);
  let mask = filled;
  if (params.maskConnectedOverride && subjectPoint) {
    mask = applyMaskOverride(
      mask,
      nearWork,
      farWork,
      sharpNear,
      sharpFar,
      raw,
      subjectPoint,
      params,
    ).mask;
  }
  if (params.maskSilhouetteEnabled && subjectPoint) {
    mask = applyMaskSilhouetteInterior(mask, subjectPoint, params).mask;
  }
  if (params.maskBlurRadius > 0) {
    mask = blurSingleChannel(mask, params.maskBlurRadius);
  }
  if (runtime.holeFillEnabled) {
    mask = fillSmallHolesInMask(mask);
  }
  if (runtime.morphCloseEnabled) {
    mask = morphCloseMask(mask);
  }
  return mask;
}

export async function rerenderMaskWithNearFallback(
  result: FusionResult,
  params: FusionParams,
  nearFallbackEnabled: boolean,
  subjectPoint?: NormalizedPoint,
): Promise<SkImage | null> {
  return rerenderMaskForDiagnostic(result, params, { nearFallbackEnabled }, subjectPoint);
}