import { AlphaType, ColorType, type SkImage } from '@shopify/react-native-skia';
import { resizeSkImage } from '@/imaging/downscale';
import { cropSkImageRect } from '@/imaging/diagnosticSubjectCrop';
import {
  computeSubjectCropRect,
  type SubjectCropRect,
} from '@/imaging/diagnosticSubjectCropCore';
import {
  buildBoundaryBandMask,
  buildNearComponentAtSubject,
} from '@/fusion/captureDataCollectContourCore';
import {
  RES_COMPARE_BAND_PX,
  clampCropRect,
  farShiftOnBand,
  formatResolutionCompareLines,
  mixedRatioOnBand,
  pickTopMixedBoundaryBlocks,
  resampleBandNearest,
  scaleCropRect,
  shiftNccOnBand,
} from '@/fusion/captureDataCollectResolutionCore';
import { buildCaptureDataCollectSheet3 } from '@/fusion/captureDataCollectSheets';
import type { FusionResult, NormalizedPoint } from '@/types';

export type ResolutionCompareAssets = {
  lines: string[];
  sheet: SkImage | null;
  crops: { tag: string; image: SkImage }[];
};

function readRgba(image: SkImage): { rgba: Uint8Array; w: number; h: number } {
  const w = image.width();
  const h = image.height();
  const rgba = image.readPixels(0, 0, {
    width: w,
    height: h,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  });
  if (!rgba) throw new Error('readPixels 失敗');
  const bytes =
    rgba instanceof Uint8Array ? rgba : new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  return { rgba: bytes, w, h };
}

function grayOf(image: SkImage): { gray: Float32Array; w: number; h: number } {
  const { rgba, w, h } = readRgba(image);
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    const r = rgba[i * 4]! / 255;
    const g = rgba[i * 4 + 1]! / 255;
    const b = rgba[i * 4 + 2]! / 255;
    gray[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }
  return { gray, w, h };
}

function maskROf(image: SkImage): { maskR: Float32Array; w: number; h: number } {
  const { rgba, w, h } = readRgba(image);
  const maskR = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) maskR[i] = rgba[i * 4]! / 255;
  return { maskR, w, h };
}

function appliedShift(result: FusionResult): { scale: number; dx: number; dy: number; applied: boolean } {
  const post = result.postScaleTranslation;
  return {
    scale: result.scaleCorrection?.appliedScale ?? 1,
    dx: post?.applied ? post.appliedDx : 0,
    dy: post?.applied ? post.appliedDy : 0,
    applied: post?.applied ?? false,
  };
}

export function buildResolutionCompareAssets(input: {
  previewFused: SkImage;
  previewMask: SkImage;
  previewNear: SkImage;
  previewFar: SkImage;
  previewResult: FusionResult;
  fullFused: SkImage;
  fullMask: SkImage;
  fullNear: SkImage;
  fullFar: SkImage;
  fullResult: FusionResult;
  fullFusedMaskBlurScale?: SkImage | null;
  fullMaskBlurScale?: SkImage | null;
  fullResultMaskBlurScale?: FusionResult | null;
  subjectPoint: NormalizedPoint;
}): ResolutionCompareAssets {
  const previewW = input.previewFused.width();
  const previewH = input.previewFused.height();
  const fullW = input.fullFused.width();
  const fullH = input.fullFused.height();
  const previewMask = maskROf(input.previewMask);
  const fullMask = maskROf(input.fullMask);
  const component = buildNearComponentAtSubject(
    previewMask.maskR,
    previewMask.w,
    previewMask.h,
    input.subjectPoint,
  );
  const previewGeom = appliedShift(input.previewResult);
  const fullGeom = appliedShift(input.fullResult);
  if (!component) {
    return {
      lines: ['【解像度比較 sharpFarAfterAlign=ON】', '解像度比較失敗(プレビューにR≥0.5連結成分なし)'],
      sheet: null,
      crops: [],
    };
  }
  const band = buildBoundaryBandMask(component, previewMask.w, previewMask.h, RES_COMPARE_BAND_PX);
  const mixedPreview = mixedRatioOnBand(previewMask.maskR, band);
  const bandOnFullMask = resampleBandNearest(band, previewMask.w, previewMask.h, fullMask.w, fullMask.h);
  const mixedFull = mixedRatioOnBand(fullMask.maskR, bandOnFullMask);
  let mixedFullMaskBlurScale: ReturnType<typeof mixedRatioOnBand> | undefined;
  if (input.fullMaskBlurScale) {
    const scaled = maskROf(input.fullMaskBlurScale);
    const bandOnScaled = resampleBandNearest(band, previewMask.w, previewMask.h, scaled.w, scaled.h);
    mixedFullMaskBlurScale = mixedRatioOnBand(scaled.maskR, bandOnScaled);
  }
  const blocks = pickTopMixedBoundaryBlocks(previewMask.maskR, band, previewMask.w, previewMask.h);
  const subjectOnPreview = computeSubjectCropRect(previewW, previewH, input.subjectPoint);
  const maskToPreviewX = previewW / previewMask.w;
  const maskToPreviewY = previewH / previewMask.h;
  const previewToFullX = fullW / previewW;
  const previewToFullY = fullH / previewH;
  const regions: { tag: string; preview: SubjectCropRect }[] = [
    { tag: 'subject', preview: subjectOnPreview },
    ...blocks.map((block, i) => ({
      tag: `edge${i + 1}`,
      preview: clampCropRect(
        scaleCropRect(block, maskToPreviewX, maskToPreviewY),
        previewW,
        previewH,
      ),
    })),
  ];

  const fullFusedAtPreview = resizeSkImage(input.fullFused, previewW, previewH);
  const grayPreview = grayOf(input.previewFused);
  const grayFullSmall = grayOf(fullFusedAtPreview);
  const bandOnPreview = resampleBandNearest(band, previewMask.w, previewMask.h, previewW, previewH);
  const fusedResidual = shiftNccOnBand(
    grayPreview.gray,
    grayFullSmall.gray,
    previewW,
    previewH,
    bandOnPreview,
  );

  const nearP = grayOf(input.previewNear);
  const farP = grayOf(input.previewFar);
  const nearF = grayOf(input.fullNear);
  const farF = grayOf(input.fullFar);
  const bandOnFull = resampleBandNearest(bandOnPreview, previewW, previewH, fullW, fullH);
  const farPreview = farShiftOnBand(
    nearP.gray,
    farP.gray,
    nearP.w,
    nearP.h,
    resampleBandNearest(bandOnPreview, previewW, previewH, nearP.w, nearP.h),
    previewGeom.scale,
    previewGeom.dx,
    previewGeom.dy,
  );
  const farFull = farShiftOnBand(
    nearF.gray,
    farF.gray,
    nearF.w,
    nearF.h,
    resampleBandNearest(bandOnFull, fullW, fullH, nearF.w, nearF.h),
    fullGeom.scale,
    fullGeom.dx,
    fullGeom.dy,
  );

  const lines = formatResolutionCompareLines({
    previewW,
    previewH,
    previewMaskW: previewMask.w,
    previewMaskH: previewMask.h,
    fullW,
    fullH,
    fullMaskW: fullMask.w,
    fullMaskH: fullMask.h,
    previewScale: previewGeom.scale,
    previewDx: previewGeom.dx,
    previewDy: previewGeom.dy,
    previewTranslationApplied: previewGeom.applied,
    fullScale: fullGeom.scale,
    fullDx: fullGeom.dx,
    fullDy: fullGeom.dy,
    fullTranslationApplied: fullGeom.applied,
    mixedPreview,
    mixedFull,
    fusedResidual,
    farPreview,
    farFull,
    boundaryBlocks: blocks.length,
    maskBlurScaleSigmaWork: input.fullResultMaskBlurScale?.maskBlurSigmaWork ?? null,
    mixedFullMaskBlurScale,
  });

  const sheetRows: SkImage[][] = [];
  const crops: { tag: string; image: SkImage }[] = [];
  for (const region of regions) {
    const previewRect = clampCropRect(region.preview, previewW, previewH);
    const fullRect = clampCropRect(
      scaleCropRect(previewRect, previewToFullX, previewToFullY),
      fullW,
      fullH,
    );
    const previewCrop = cropSkImageRect(input.previewFused, previewRect);
    const fullNative = cropSkImageRect(input.fullFused, fullRect);
    const fullMatched = resizeSkImage(fullNative, previewCrop.width(), previewCrop.height());
    const fullBlurScale =
      input.fullFusedMaskBlurScale != null
        ? cropSkImageRect(input.fullFusedMaskBlurScale, fullRect)
        : fullNative;
    sheetRows.push([previewCrop, fullMatched, fullNative, fullBlurScale]);
    crops.push({ tag: `resCompare_${region.tag}_fullMatched`, image: fullMatched });
    crops.push({ tag: `resCompare_${region.tag}_fullNative`, image: fullNative });
    if (input.fullFusedMaskBlurScale != null) {
      crops.push({ tag: `resCompare_${region.tag}_fullMaskBlurScale`, image: fullBlurScale });
    }
  }
  const sheet = sheetRows.length > 0 ? buildCaptureDataCollectSheet3(sheetRows) : null;
  return { lines, sheet, crops };
}
