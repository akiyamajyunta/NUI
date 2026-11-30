import { blendImages } from '@/fusion/blendPass';
import {
  DIAG_MASK_SHARP_WINDOW_RADIUS,
  rerenderMaskForDiagnostic,
  rerenderMaskWithNearFallback,
} from '@/fusion/diagnosticRerenderMask';
import type { SubjectLocalResidual } from '@/fusion/subjectLocalAlign';
import { loadImage } from '@/imaging/loadImage';
import type { SkImage } from '@shopify/react-native-skia';
import { readRgbMeans } from '@/imaging/imagePixels';
import { colorCorrectionFromMeans, IDENTITY_COLOR } from '@/imaging/colorStats';
import { encodeToCacheJpeg } from '@/imaging/saveImage';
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

/** 診断: FAR 鮮鋭度を位置合わせ後グリッドで計算しマスク再生成→再ブレンド */
export async function reblendPreviewWithSharpFarAligned(
  result: FusionResult,
  params: FusionParams,
  subjectPoint?: NormalizedPoint,
): Promise<string | null> {
  const mask = await rerenderMaskForDiagnostic(
    result,
    params,
    { sharpFarAfterAlign: true },
    subjectPoint,
  );
  if (!mask) return null;
  return reblendFusionPreview(result, params, {
    maskImage: mask,
    forceReblend: true,
    cachePrefix: 'sharp-far-aligned-preview',
  });
}