import { blendImages } from '@/fusion/blendPass';
import {
  DIAG_MASK_SHARP_WINDOW_RADIUS,
  rerenderMaskForDiagnostic,
  rerenderMaskWithNearFallback,
} from '@/fusion/diagnosticRerenderMask';
import { expandNearMaskOutward } from '@/fusion/maskNearExpand';
import { applySubjectInteriorNearToMask } from '@/fusion/maskSubjectInteriorNear';
import { replaceSmallFarIslandsOnMask } from '@/fusion/maskFarIslandToNear';
import { scaleSubjectLocalResidualToOutput, type SubjectLocalResidual } from '@/fusion/subjectLocalAlign';
import { DIAG_NEAR_BIAS_PREVIEW } from '@/config/constants';
import { loadImage } from '@/imaging/loadImage';
import type { SkImage } from '@shopify/react-native-skia';
import { readRgbMeans } from '@/imaging/imagePixels';
import { colorCorrectionFromMeans, IDENTITY_COLOR } from '@/imaging/colorStats';
import { encodeToCacheJpeg } from '@/imaging/saveImage';
import { measureSubjectLocalResidualWide16Preview } from '@/perf/localPointAlignDiagnostic';
import type { FusionParams, FusionResult, NormalizedPoint } from '@/types';

export type ReblendPreviewOpts = {
  /** 診断: postScaleTranslation を 0 にする（拡大率のみ） */
  forceTranslationZero?: boolean;
  subjectLocalResidual?: SubjectLocalResidual | null;
  cachePrefix?: string;
  maskImage?: SkImage;
  /** 本番と同一ブレンドでもマスク差し替え等で再実行 */
  forceReblend?: boolean;
};

/** 合成済み debug レイヤーからプレビューのみ再ブレンド（診断専用・fuse 既定パスは触らない） */
export async function reblendFusionPreview(
  result: FusionResult,
  params: FusionParams,
  opts?: ReblendPreviewOpts,
): Promise<string | null> {
  const dbg = result.debug;
  if (!dbg?.nearUri || !dbg?.farUri || !dbg?.maskUri) return null;
  const residual = opts?.subjectLocalResidual;
  const hasLocal =
    residual && (Math.abs(residual.dx) > 1e-4 || Math.abs(residual.dy) > 1e-4);
  if (!opts?.forceReblend && !opts?.forceTranslationZero && !hasLocal) {
    return null;
  }
  const maskImage = opts?.maskImage;
  const [nearLoaded, farLoaded, maskLoaded] = await Promise.all([
    loadImage(dbg.nearUri),
    loadImage(dbg.farUri),
    maskImage ? Promise.resolve(null) : loadImage(dbg.maskUri),
  ]);
  let color = IDENTITY_COLOR;
  if (params.colorMatch) {
    const meanNear = readRgbMeans(nearLoaded.image);
    const meanFar = readRgbMeans(farLoaded.image);
    color = colorCorrectionFromMeans(meanNear, meanFar);
  }
  const farScale = result.scaleCorrection?.appliedScale ?? 1;
  const post = result.postScaleTranslation;
  const farShift = opts?.forceTranslationZero
    ? { dx: 0, dy: 0 }
    : {
        dx: post?.applied ? post.appliedDx : 0,
        dy: post?.applied ? post.appliedDy : 0,
      };
  const blended = blendImages(
    nearLoaded.image,
    farLoaded.image,
    maskImage ?? maskLoaded!.image,
    params,
    color.gain,
    color.bias,
    result.alignOffset,
    farScale,
    farShift,
    hasLocal ? residual : null,
  );
  const prefix = opts?.cachePrefix ?? 'reblend-preview';
  return encodeToCacheJpeg(blended, prefix);
}

export async function reblendPreviewWithSubjectLocal(
  result: FusionResult,
  params: FusionParams,
  residual: SubjectLocalResidual,
  forceTranslationZero = false,
): Promise<string | null> {
  return reblendFusionPreview(result, params, {
    forceTranslationZero,
    subjectLocalResidual: residual,
    cachePrefix: 'subject-local-preview',
  });
}

export async function reblendPreviewWithoutTranslation(
  result: FusionResult,
  params: FusionParams,
): Promise<string | null> {
  return reblendFusionPreview(result, params, {
    forceTranslationZero: true,
    cachePrefix: 'no-translation-preview',
  });
}

/** 診断: 低テクスチャ補完（NEARフォールバック）を外したマスクで再ブレンド */
export async function reblendPreviewWithoutNearFallback(
  result: FusionResult,
  params: FusionParams,
  subjectPoint?: NormalizedPoint,
): Promise<string | null> {
  const mask = await rerenderMaskWithNearFallback(result, params, false, subjectPoint);
  if (!mask) return null;
  return reblendFusionPreview(result, params, {
    maskImage: mask,
    forceReblend: true,
    cachePrefix: 'no-near-fallback-preview',
  });
}

/** 診断: nearBias のみ上げてマスク再生成→再ブレンド（他パラメータ不変） */
export async function reblendPreviewWithNearBias010(
  result: FusionResult,
  params: FusionParams,
  subjectPoint?: NormalizedPoint,
  nearBias = DIAG_NEAR_BIAS_PREVIEW,
): Promise<string | null> {
  const variant: FusionParams = { ...params, nearBias };
  const mask = await rerenderMaskForDiagnostic(result, variant, {}, subjectPoint);
  if (!mask) return null;
  return reblendFusionPreview(result, params, {
    maskImage: mask,
    forceReblend: true,
    cachePrefix: 'nearbias010-preview',
  });
}

/** 診断: 鮮鋭度窓半径を下げてマスク輪郭を再生成し再ブレンド */
export async function reblendPreviewWithSharpWindowRadius(
  result: FusionResult,
  params: FusionParams,
  sharpWindowRadius: number,
  subjectPoint?: NormalizedPoint,
): Promise<string | null> {
  const mask = await rerenderMaskForDiagnostic(
    result,
    params,
    { sharpWindowRadius },
    subjectPoint,
  );
  if (!mask) return null;
  return reblendFusionPreview(result, params, {
    maskImage: mask,
    forceReblend: true,
    cachePrefix: `sharp-r${sharpWindowRadius}-preview`,
  });
}

export { DIAG_MASK_SHARP_WINDOW_RADIUS };

/** 診断: 本番(ON)に対し、未ワープ FAR の鮮鋭度でマスク再生成→再ブレンド */
export async function reblendPreviewWithSharpFarAligned(
  result: FusionResult,
  params: FusionParams,
  subjectPoint?: NormalizedPoint,
): Promise<string | null> {
  const mask = await rerenderMaskForDiagnostic(
    result,
    params,
    { sharpFarAfterAlign: false },
    subjectPoint,
  );
  if (!mask) return null;
  return reblendFusionPreview(result, params, {
    maskImage: mask,
    forceReblend: true,
    cachePrefix: 'sharp-far-align-off-preview',
  });
}

/** 診断: 本番と同手順でマスク再生成→ぼかし後に NEAR=1 を半径2px max 膨張→再ブレンド */
export async function reblendPreviewWithNearMaskExpand(
  result: FusionResult,
  params: FusionParams,
  subjectPoint?: NormalizedPoint,
): Promise<string | null> {
  const mask = await rerenderMaskForDiagnostic(result, params, {}, subjectPoint);
  if (!mask) return null;
  const expanded = expandNearMaskOutward(mask);
  return reblendFusionPreview(result, params, {
    maskImage: expanded,
    forceReblend: true,
    cachePrefix: 'near-mask-expand-preview',
  });
}

/** 診断: マスク再生成→被写体連結成分(R≥0.9)を穴埋め→max 合成→再ブレンド */
export async function reblendPreviewWithSubjectInteriorNear(
  result: FusionResult,
  params: FusionParams,
  subjectPoint: NormalizedPoint,
): Promise<string | null> {
  const mask = await rerenderMaskForDiagnostic(result, params, {}, subjectPoint);
  if (!mask) return null;
  const merged = applySubjectInteriorNearToMask(mask, subjectPoint);
  if (!merged) return null;
  return reblendFusionPreview(result, params, {
    maskImage: merged,
    forceReblend: true,
    cachePrefix: 'subject-interior-near-preview',
  });
}

/** 診断: マスク再生成完了後に小面積FAR島をNEAR=1化→再ブレンド（ぼかし・穴埋め・closing後） */
/** 診断: 被写体±8張り付き時は広±16残差で mask0.5〜0.85 に FAR 局所平行移動 */
export async function reblendPreviewWithSubjectLocalWide16(
  nearUri: string,
  farUri: string,
  result: FusionResult,
  params: FusionParams,
  subjectPoint: NormalizedPoint,
  forceTranslationZero = false,
): Promise<string | null> {
  const measured = await measureSubjectLocalResidualWide16Preview(nearUri, farUri, subjectPoint, result);
  if (!measured) return null;
  const residual = scaleSubjectLocalResidualToOutput(
    measured.dx,
    measured.dy,
    measured.previewW,
    measured.previewH,
    result.width,
    result.height,
  );
  return reblendPreviewWithSubjectLocal(result, params, residual, forceTranslationZero);
}

export async function reblendPreviewWithThinLineNear(
  result: FusionResult,
  params: FusionParams,
  subjectPoint?: NormalizedPoint,
): Promise<string | null> {
  const mask = await rerenderMaskForDiagnostic(result, params, {}, subjectPoint);
  if (!mask) return null;
  const cleaned = replaceSmallFarIslandsOnMask(mask);
  return reblendFusionPreview(result, params, {
    maskImage: cleaned,
    forceReblend: true,
    cachePrefix: 'thin-line-near-preview',
  });
}