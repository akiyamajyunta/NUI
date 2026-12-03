import {
  reblendPreviewWithoutNearFallback,
  reblendPreviewWithoutTranslation,
  reblendPreviewWithNearBias010,
  reblendPreviewWithNearMaskExpand,
  reblendPreviewWithSubjectInteriorNear,
  reblendPreviewWithSubjectLocalWide16,
  reblendPreviewWithThinLineNear,
  reblendPreviewWithSharpFarAligned,
  reblendPreviewWithSharpWindowRadius,
  reblendPreviewWithSubjectLocal,
} from '@/fusion/reblendSubjectLocal';
import { scaleSubjectLocalResidualToOutput } from '@/fusion/subjectLocalAlign';
import {
  cropSubjectPreviewUri,
  loadSubjectCropRectFromMaskUri,
  type SubjectCropRectFromMask,
} from '@/imaging/diagnosticSubjectCrop';
import { encodeMaskMidHighlightJpeg } from '@/imaging/maskMidHighlight';
import { measureSubjectLocalResidualOnly } from '@/perf/localPointAlignDiagnostic';
import type { FusionParams, FusionResult, NormalizedPoint } from '@/types';

export type {
  FiveScreenshotShotSpec,
  FiveScreenshotUiSnapshot,
  PlannedFiveScreenshotShot,
} from '@/imaging/diagnosticFiveScreenshotsCore';
export {
  DIAG_FIVE_SHOT_SKIP_NOTRANS_REASON,
  FIVE_DIAG_SCREENSHOT_SPECS,
  planFiveDiagnosticScreenshots,
  shouldSkipNoTranslationReblendShot,
} from '@/imaging/diagnosticFiveScreenshotsCore';

import type { FiveScreenshotShotSpec } from '@/imaging/diagnosticFiveScreenshotsCore';

export type ResolveFiveShotContext = {
  result: FusionResult;
  params: FusionParams;
  nearUri: string;
  farUri: string;
  nearPoint: NormalizedPoint;
  /** 被写体拡大3枚で共有する矩形（マスク座標系） */
  subjectCropFromMask?: SubjectCropRectFromMask | null;
};

async function ensureSubjectCropFromMask(ctx: ResolveFiveShotContext): Promise<SubjectCropRectFromMask | null> {
  if (ctx.subjectCropFromMask !== undefined) {
    return ctx.subjectCropFromMask;
  }
  const maskUri = ctx.result.debug?.maskUri;
  if (!maskUri) {
    ctx.subjectCropFromMask = null;
    return null;
  }
  try {
    ctx.subjectCropFromMask = await loadSubjectCropRectFromMaskUri(maskUri, ctx.nearPoint);
    return ctx.subjectCropFromMask;
  } catch {
    ctx.subjectCropFromMask = null;
    return null;
  }
}

/** 画面のスイッチを変えず、1枚分のプレビュー URI を解決（診断スクショ専用） */
export async function resolveFiveShotPreviewUri(
  spec: FiveScreenshotShotSpec,
  ctx: ResolveFiveShotContext,
): Promise<string | null> {
  const { result, params, nearUri, farUri, nearPoint } = ctx;
  if (spec.kind === 'subject_crop') {
    let src: string | null = null;
    if (spec.id === 'crop_result') src = result.imageUri;
    else if (spec.id === 'crop_near') src = result.debug?.nearUri ?? nearUri ?? null;
    else if (spec.id === 'crop_mask') src = result.debug?.maskUri ?? null;
    if (!src) return null;
    const cropFromMask = await ensureSubjectCropFromMask(ctx);
    return cropSubjectPreviewUri(src, spec.filenameTag, cropFromMask, nearPoint);
  }
  if (spec.id === 'mask_mid') {
    const maskUri = result.debug?.maskUri;
    if (!maskUri) return null;
    return encodeMaskMidHighlightJpeg(maskUri);
  }
  if (spec.viewMode === 'near') {
    return result.debug?.nearUri ?? nearUri ?? null;
  }
  if (spec.viewMode === 'far') {
    return result.debug?.farUri ?? farUri ?? null;
  }
  if (spec.viewMode === 'mask') {
    return result.debug?.maskUri ?? null;
  }
  if (spec.viewMode !== 'result') {
    return result.imageUri;
  }
  if (spec.nearFallbackOff) {
    return reblendPreviewWithoutNearFallback(result, params, nearPoint);
  }
  if (spec.sharpWindowRadius != null) {
    return reblendPreviewWithSharpWindowRadius(result, params, spec.sharpWindowRadius, nearPoint);
  }
  if (spec.nearBias010) {
    return reblendPreviewWithNearBias010(result, params, nearPoint);
  }
  if (spec.sharpFarAligned) {
    return reblendPreviewWithSharpFarAligned(result, params, nearPoint);
  }
  if (spec.nearMaskExpand) {
    return reblendPreviewWithNearMaskExpand(result, params, nearPoint);
  }
  if (spec.subjectInteriorNear) {
    return reblendPreviewWithSubjectInteriorNear(result, params, nearPoint);
  }
  if (spec.thinLineNear) {
    return reblendPreviewWithThinLineNear(result, params, nearPoint);
  }
  if (spec.subjectLocalWide16) {
    const uri = await reblendPreviewWithSubjectLocalWide16(
      nearUri,
      farUri,
      result,
      params,
      nearPoint,
      spec.noTranslationPreview,
    );
    return uri ?? result.imageUri;
  }
  if (spec.subjectLocalAlign) {
    const measured = await measureSubjectLocalResidualOnly(nearUri, farUri, nearPoint, result);
    if (!measured) return null;
    const residual = scaleSubjectLocalResidualToOutput(
      measured.dx,
      measured.dy,
      measured.previewW,
      measured.previewH,
      result.width,
      result.height,
    );
    const uri = await reblendPreviewWithSubjectLocal(
      result,
      params,
      residual,
      spec.noTranslationPreview,
    );
    return uri ?? result.imageUri;
  }
  if (spec.noTranslationPreview) {
    const uri = await reblendPreviewWithoutTranslation(result, params);
    return uri ?? result.imageUri;
  }
  return result.imageUri;
}